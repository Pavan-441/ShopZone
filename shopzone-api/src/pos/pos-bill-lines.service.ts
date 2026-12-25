import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { r2 } from '../common/money';
import { requireStoreId } from '../common/store-context';
import { BatchAllocation, allocationCost, takeBack, takeFrom } from '../inventory/allocations';
import { InventoryService } from '../inventory/inventory.service';
import { StoreTransaction } from '../prisma/prisma.service';
import { remainingLine } from './pos-money';
import type { PricedLine } from './pos-pricing.service';

const LOCKED_BILL = {
  items: {
    include: { allocations: { orderBy: { id: 'asc' } } },
    orderBy: { id: 'asc' },
  },
  payments: true,
  shift: { select: { status: true } },
} as const;

/** A bill's lines and the stock behind them. Every method runs inside the caller's transaction. */
@Injectable()
export class PosBillLinesService {
  constructor(
    private readonly inventoryService: InventoryService,
  ) {}

  /** Loads a bill with its row locked, so only one void, edit or exchange of it can run at a time. */
  async lockBill(tx: StoreTransaction, billId: number) {
    const storeId = requireStoreId('POS bill');
    // Raw SQL is not rewritten by the scoped client, so the store filter is written out here.
    const rows = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM pos_bills WHERE id = ${billId} AND store_id = ${storeId} FOR UPDATE`;
    if (rows.length === 0)
      throw new NotFoundException(`POS Bill #${billId} not found`);
    return tx.posBill.findUniqueOrThrow({
      where: { id: BigInt(billId) },
      include: LOCKED_BILL,
    });
  }

  async saveHeldLines(
    tx: StoreTransaction,
    billId: bigint,
    lines: readonly PricedLine[],
  ): Promise<number> {
    for (const line of lines)
      await tx.posBillItem.create({
        data: { ...this.itemData(billId, line), unitCost: 0 },
      });
    return 0;
  }

  /** Takes the lines' stock first-expiry-first-out and saves each line with the batches it came from. Returns the cost. */
  async sellLines(
    tx: StoreTransaction,
    billId: bigint,
    lines: readonly PricedLine[],
    cashierId: number,
  ): Promise<number> {
    if (lines.length === 0) return 0;
    const allocated = await this.inventoryService.allocateFefo(
      tx,
      lines.map((l) => ({
        productId: Number(l.product.id),
        productName: l.product.name || `Product #${l.product.id}`,
        quantity: l.quantity,
      })),
      billId,
      cashierId,
      { movementType: 'POS_SALE', referenceType: 'POS_BILL' },
    );
    const pools = new Map<bigint, readonly BatchAllocation[]>();
    let totalCost = 0;
    for (const line of lines) {
      const pool =
        pools.get(line.product.id) ??
        allocated.get(Number(line.product.id))?.allocations ??
        [];
      const { taken, rest } = takeFrom(pool, line.quantity);
      pools.set(line.product.id, rest);
      const cost = allocationCost(taken);
      totalCost += cost;
      const item = await tx.posBillItem.create({
        data: {
          ...this.itemData(billId, line),
          batchId: taken.at(0)?.batchId ?? null,
          unitCost: cost / line.quantity,
        },
      });
      await tx.posBillItemAllocation.createMany({
        data: taken.map((part) => ({ ...part, posBillItemId: item.id })),
      });
    }
    return r2(totalCost);
  }

  /**
   * Deletes the lines and payments a bill had when it was locked. Call it after the bill's new lines are saved.
   *
   * The ids and the order are about what MySQL locks. A DELETE by bill also locks the gap after the bill's rows,
   * usually the end of the table, where every other till's new rows go; a DELETE by id does not. Deleting a held line
   * locks such a gap in the allocations table as well, through its foreign key, unless the bill's new allocations are
   * already in it. Done otherwise, two tills that complete held bills at the same moment deadlock.
   */
  async clearLines(
    tx: StoreTransaction,
    old: Partial<Pick<LockedBill, 'items' | 'payments'>>,
  ): Promise<void> {
    const items = (old.items ?? []).map((item) => item.id);
    const payments = (old.payments ?? []).map((payment) => payment.id);
    if (items.length > 0)
      await tx.posBillItem.deleteMany({ where: { id: { in: items } } });
    if (payments.length > 0)
      await tx.posPayment.deleteMany({ where: { id: { in: payments } } });
  }

  async restoreItems(
    tx: StoreTransaction,
    bill: LockedBill,
    movementType: string,
    notes: string,
    cashierId: number,
  ): Promise<void> {
    for (const part of bill.items.flatMap((item) => this.batchesOf(item))) {
      await this.inventoryService.moveStock(tx, {
        batchId: part.batchId,
        qtyDelta: part.quantity,
        movementType,
        referenceType: 'POS_BILL',
        referenceId: bill.id,
        notes,
        performedBy: cashierId,
      });
    }
  }

  /** Takes `qty` units of a product back from the bill's lines, restocks their batches and returns the credit they earn. */
  async takeBackProduct(
    tx: StoreTransaction,
    bill: LockedBill,
    productId: number,
    qty: number,
    cashierId: number,
  ): Promise<number> {
    const lines = bill.items.filter((i) => Number(i.productId) === productId);
    const billed = lines.reduce((sum, l) => sum + l.qty, 0);
    if (billed === 0)
      throw new BadRequestException(
        `Product #${productId} is not in bill ${bill.billNumber}`,
      );
    if (qty > billed) {
      throw new BadRequestException(
        `Return qty (${qty}) exceeds billed qty (${billed}) for ${lines[0].productName}`,
      );
    }

    let left = qty;
    let credit = 0;
    for (const line of lines) {
      const units = Math.min(left, line.qty);
      if (units === 0) break;
      left -= units;
      const { returned, kept } = takeBack(this.batchesOf(line), units);
      for (const part of returned) {
        await this.inventoryService.moveStock(tx, {
          batchId: part.batchId,
          qtyDelta: part.quantity,
          movementType: 'EXCHANGE_RETURN_IN',
          referenceType: 'POS_BILL',
          referenceId: bill.id,
          notes: `Exchange return on ${bill.billNumber}`,
          performedBy: cashierId,
        });
      }
      if (units === line.qty) {
        await tx.posBillItem.deleteMany({ where: { id: line.id } });
        credit = r2(credit + line.lineTotal);
        continue;
      }
      const rest = remainingLine(line, units);
      credit = r2(credit + line.lineTotal - rest.lineTotal);
      await tx.posBillItem.updateMany({
        where: { id: line.id },
        data: {
          ...rest,
          batchId: kept.at(0)?.batchId ?? line.batchId,
          ...(line.manualDiscount !== null
            ? {
                manualDiscount: r2((line.manualDiscount * rest.qty) / line.qty),
              }
            : {}),
          ...(kept.length > 0
            ? { unitCost: allocationCost(kept) / rest.qty }
            : {}),
        },
      });
      await tx.posBillItemAllocation.deleteMany({
        where: { posBillItemId: line.id },
      });
      await tx.posBillItemAllocation.createMany({
        data: kept.map(({ batchId, quantity, unitCost }) => ({
          posBillItemId: line.id,
          batchId,
          quantity,
          unitCost,
        })),
      });
    }
    return credit;
  }

  /** The batches a line came from. Lines sold before allocations were stored only know their first batch. */
  private batchesOf(
    item: LockedBill['items'][number],
  ): readonly BatchAllocation[] {
    if (item.allocations.length > 0) return item.allocations;
    return item.batchId
      ? [{ batchId: item.batchId, quantity: item.qty, unitCost: item.unitCost }]
      : [];
  }

  private itemData(billId: bigint, line: PricedLine) {
    return {
      posBillId: billId,
      productId: line.product.id,
      productName: line.product.name || `Product #${line.product.id}`,
      hsnCode: line.product.hsnCode || null,
      qty: line.quantity,
      mrp: line.product.mrp ?? null,
      unitPrice: line.unitPrice,
      discountAmount: line.tax.discountAmount,
      manualDiscount: line.manualDiscount,
      gstRate: line.product.gstRate ?? 0,
      taxableAmount: line.tax.taxableAmount,
      taxAmount: line.tax.taxAmount,
      lineTotal: line.tax.lineTotal,
    };
  }
}

export type LockedBill = Awaited<ReturnType<PosBillLinesService['lockBill']>>;

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.service';
import { postCustomerLedger } from '../common/customer-ledger';
import { nextFyDocumentNumber } from '../common/document-numbers';
import { r2, sumBy } from '../common/money';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { PromosService } from '../promos/promos.service';
import { CreatePosBillDto, ExchangePosBillDto } from './dto/pos.dto';
import type { LockedBill } from './pos-bill-lines.service';
import { PosBillLinesService } from './pos-bill-lines.service';
import { PosBillMoneyService } from './pos-bill-money.service';
import { PosCustomersService } from './pos-customers.service';
import { headerFigures, netByMethod, settle } from './pos-money';
import type { PricedBill } from './pos-pricing.service';
import { PosPricingService } from './pos-pricing.service';

/** A held bill's number: not a GST number, so holding and dropping bills leaves no gaps in the invoice series. */
const HOLD_PREFIX = 'HOLD-';

const FULL_BILL = {
  items: true,
  payments: true,
  shift: { include: { cashier: { select: { id: true, name: true } } } },
} as const;

const NOTES_MAX = 300;

/**
 * Counter bills: hold, complete, correct, void and exchange. Each change runs in one transaction with the bill locked.
 * Prices, stock lines and payments are worked out by the services next to this one.
 */
@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: PosCustomersService,
    private readonly pricing: PosPricingService,
    private readonly lines: PosBillLinesService,
    private readonly money: PosBillMoneyService,
    private readonly promosService: PromosService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async listBills(status?: string, shiftId?: number, storeId = 1) {
    return this.prisma.posBill.findMany({
      where: {
        storeId: BigInt(storeId),
        ...(status ? { status } : {}),
        ...(shiftId ? { shiftId: BigInt(shiftId) } : {}),
      },
      include: {
        items: true,
        payments: true,
        shift: { select: { status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getBill(id: number) {
    const bill = await this.prisma.posBill.findUnique({
      where: { id: BigInt(id) },
      include: FULL_BILL,
    });
    if (!bill) throw new NotFoundException(`POS Bill #${id} not found`);
    return bill;
  }

  async createBill(cashierId: number, dto: CreatePosBillDto, storeId = 1) {
    const shift = await this.openShiftOf(cashierId);
    if (!shift) {
      throw new ConflictException(
        'No open POS shift. Open a shift before creating bills.',
      );
    }
    await this.customers.assertCustomer(dto.customerId);
    const priced = await this.pricing.priceBill(dto, storeId);
    return this.prisma.$transaction(async (tx) => {
      const draft = await tx.posBill.create({
        data: {
          billNumber: `${HOLD_PREFIX}${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          shiftId: shift.id,
          status: 'HELD',
          verificationHash: crypto.randomBytes(16).toString('hex'),
        },
      });
      return this.writeBill(tx, draft, dto, priced, cashierId, shift.id);
    });
  }

  async completeHeldBill(
    billId: number,
    cashierId: number,
    dto: CreatePosBillDto,
    storeId = 1,
  ) {
    const shift = await this.openShiftOf(cashierId);
    if (!shift) throw new ConflictException('No open POS shift.');
    await this.customers.assertCustomer(dto.customerId);
    const priced = await this.pricing.priceBill(dto, storeId);
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lines.lockBill(tx, billId);
      if (existing.status !== 'HELD') {
        throw new ConflictException('Only HELD bills can be completed');
      }
      return this.writeBill(
        tx,
        existing,
        { ...dto, hold: false },
        priced,
        cashierId,
        shift.id,
      );
    });
  }

  /**
   * Changes a held bill, or corrects a completed one while its shift is still open. A completed bill can never go back to
   * held: that would take a paid sale out of the day's sales and cash. Once the shift is closed the drawer has been
   * counted, so later corrections are exchanges.
   */
  async updateBill(
    billId: number,
    cashierId: number,
    dto: CreatePosBillDto,
    storeId = 1,
  ) {
    await this.customers.assertCustomer(dto.customerId);
    const seen = await this.prisma.posBill.findUnique({
      where: { id: BigInt(billId) },
    });
    if (!seen) throw new NotFoundException(`POS Bill #${billId} not found`);
    const heldCoupon = seen.status === 'COMPLETED' ? seen.couponCode : null;
    const priced = await this.pricing.priceBill(dto, storeId, heldCoupon);

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lines.lockBill(tx, billId);
      if (existing.status !== 'HELD' && existing.status !== 'COMPLETED') {
        throw new ConflictException(`Cannot edit a ${existing.status} bill`);
      }
      const wasCompleted = existing.status === 'COMPLETED';
      if (wasCompleted && dto.hold) {
        throw new ConflictException(
          'A completed bill cannot be put on hold. Void it instead.',
        );
      }
      if (existing.shift.status !== 'OPEN') {
        throw new ConflictException(
          wasCompleted
            ? 'The shift of this bill is closed. Use an exchange to correct it.'
            : 'The shift of this held bill is closed. Recall it and complete it in your own shift.',
        );
      }
      if (wasCompleted) {
        await this.lines.restoreItems(
          tx,
          existing,
          'ORDER_CANCEL_RESTORE',
          `Edit of ${existing.billNumber}`,
          cashierId,
        );
        await this.money.reverseKhata(
          tx,
          existing,
          `Edit of ${existing.billNumber}`,
          cashierId,
        );
        if (existing.couponCode)
          await this.promosService.releaseCoupon(tx, existing.couponCode);
      }
      const saved = await this.writeBill(
        tx,
        existing,
        dto,
        priced,
        cashierId,
        existing.shiftId,
      );

      if (wasCompleted) {
        await this.audit?.log({
          actorId: cashierId,
          action: 'POS_BILL_EDIT',
          entityType: 'POS_BILL',
          entityId: existing.id,
          before: this.auditView(existing),
          after: this.auditView(saved),
        });
      }
      return saved;
    });
  }

  /**
   * Cancels a bill: stock goes back to the batches it came from, khata is reversed, and the money is given back out of the
   * bill's own shift if that is still open, otherwise out of the current shift of whoever voids it.
   */
  async voidBill(billId: number, cashierId: number, reason?: string) {
    return this.prisma.$transaction(async (tx) => {
      const bill = await this.lines.lockBill(tx, billId);
      if (bill.status === 'VOIDED')
        throw new ConflictException('Bill is already voided');
      if (bill.status !== 'HELD' && bill.status !== 'COMPLETED') {
        throw new ConflictException(`Cannot void a ${bill.status} bill`);
      }

      if (bill.status === 'COMPLETED') {
        await this.lines.restoreItems(
          tx,
          bill,
          'ORDER_CANCEL_RESTORE',
          reason?.trim()
            ? `POS void: ${reason.trim()}`
            : `POS bill ${bill.billNumber} voided`,
          cashierId,
        );
        await this.money.reverseKhata(
          tx,
          bill,
          `POS bill ${bill.billNumber} voided`,
          cashierId,
        );
        const refunds = [...netByMethod(bill.payments)]
          .filter(([method, amount]) => method !== 'KHATA_CREDIT' && amount > 0)
          .map(([method, amount]) => ({ method, amount: -amount }));
        await this.money.savePayments(
          tx,
          bill.id,
          await this.money.moneyShift(tx, bill, cashierId, refunds),
          refunds,
          'Void',
        );
        if (bill.couponCode)
          await this.promosService.releaseCoupon(tx, bill.couponCode);
      }

      const voided = await tx.posBill.update({
        where: { id: bill.id },
        data: { status: 'VOIDED', notes: reason?.trim() || bill.notes },
        include: { items: true, payments: true },
      });
      await this.audit?.log({
        actorId: cashierId,
        action: 'POS_BILL_VOID',
        entityType: 'POS_BILL',
        entityId: bill.id,
        before: this.auditView(bill),
        after: { status: voided.status, reason: reason?.trim() ?? null },
      });
      return voided;
    });
  }

  /**
   * Takes items back and optionally sells others on the same bill. Afterwards every header figure (tax, discount, round-off
   * and cost included) is worked out again from the lines. If the customer owes more it is collected like a new bill; if
   * the shop owes money, it first comes off this bill's khata and the rest is paid out as `refundMethod`.
   */
  async exchangeBill(
    billId: number,
    cashierId: number,
    dto: ExchangePosBillDto,
    storeId = 1,
  ) {
    const seen = await this.prisma.posBill.findUnique({
      where: { id: BigInt(billId) },
    });
    if (!seen) throw new NotFoundException(`POS Bill #${billId} not found`);
    const customerId = seen.customerId ? Number(seen.customerId) : undefined;
    const priced = await this.pricing.priceBill(
      {
        items: dto.newItems ?? [],
        customerId,
        placeOfSupplyStateCode: seen.placeOfSupplyStateCode,
      },
      storeId,
    );
    const returns = new Map<number, number>();
    for (const line of dto.returnItems)
      returns.set(
        line.productId,
        (returns.get(line.productId) ?? 0) + line.qty,
      );

    return this.prisma.$transaction(async (tx) => {
      const bill = await this.lines.lockBill(tx, billId);
      if (bill.status !== 'COMPLETED') {
        throw new ConflictException(
          `Only COMPLETED bills can be exchanged (current: ${bill.status})`,
        );
      }

      let returnCredit = 0;
      for (const [productId, qty] of returns) {
        returnCredit = r2(
          returnCredit +
            (await this.lines.takeBackProduct(tx, bill, productId, qty, cashierId)),
        );
      }
      await this.lines.sellLines(tx, bill.id, priced.lines, cashierId);

      const lines = await tx.posBillItem.findMany({
        where: { posBillId: bill.id },
      });
      const header = headerFigures(
        lines.map((l) => ({ ...l, cost: l.unitCost * l.qty })),
        priced.interState,
      );
      const netDifference = r2(header.totalAmount - bill.totalAmount);
      const newItemsTotal = sumBy(priced.lines, (l) => l.tax.lineTotal);
      const money = this.money.exchangeMoney(netDifference, bill, dto);
      const shiftId = await this.money.moneyShift(
        tx,
        bill,
        cashierId,
        money.payments,
      );
      await this.money.savePayments(tx, bill.id, shiftId, money.payments, 'Exchange');

      const khataDelta = sumBy(
        money.payments.filter((p) => p.method === 'KHATA_CREDIT'),
        (p) => p.amount,
      );
      if (khataDelta !== 0 && bill.customerId) {
        await postCustomerLedger(tx, {
          customerId: bill.customerId,
          entryType: khataDelta > 0 ? 'DEBIT' : 'CREDIT',
          amount: Math.abs(khataDelta),
          paymentMode: 'KHATA_CREDIT',
          referenceType: 'POS_BILL',
          referenceId: bill.id,
          notes: `Exchange on ${bill.billNumber}`,
          createdBy: cashierId,
        });
      }

      const onKhata = r2(this.money.khataOn(bill) + khataDelta);
      const dueAmount = Math.min(header.totalAmount, Math.max(0, onKhata));
      const note = `Exchange: -${returnCredit.toFixed(2)} +${newItemsTotal.toFixed(2)} (Net ${netDifference >= 0 ? '+' : ''}${netDifference.toFixed(2)})${dto.notes?.trim() ? ` · ${dto.notes.trim()}` : ''}`;
      const updated = await tx.posBill.update({
        where: { id: bill.id },
        data: {
          ...header,
          status: lines.length === 0 ? 'RETURNED' : 'COMPLETED',
          paidAmount: r2(header.totalAmount - dueAmount),
          dueAmount,
          notes: (bill.notes ? `${bill.notes} | ${note}` : note).slice(
            0,
            NOTES_MAX,
          ),
        },
        include: FULL_BILL,
      });
      await this.audit?.log({
        actorId: cashierId,
        action: 'POS_BILL_EXCHANGE',
        entityType: 'POS_BILL',
        entityId: bill.id,
        before: this.auditView(bill),
        after: {
          ...this.auditView(updated),
          returnCredit,
          newItemsTotal,
          netDifference,
        },
      });
      return {
        bill: updated,
        returnCredit,
        newItemsTotal,
        netDifference,
        change: money.change,
      };
    });
  }

  /**
   * Fills a bill's row from priced lines: held (no stock, money or GST number moves) or completed (all of them do). The bill
   * must be new, or its earlier effects already undone; the lines and payments it had are replaced here.
   */
  private async writeBill(
    tx: StoreTransaction,
    bill: Pick<LockedBill, 'id' | 'billNumber' | 'status'> &
      Partial<Pick<LockedBill, 'items' | 'payments'>>,
    dto: CreatePosBillDto,
    priced: PricedBill,
    cashierId: number,
    shiftId: bigint,
  ) {
    const hold = Boolean(dto.hold);
    const cost = hold
      ? await this.lines.saveHeldLines(tx, bill.id, priced.lines)
      : await this.lines.sellLines(tx, bill.id, priced.lines, cashierId);
    const header = {
      ...headerFigures(priced.lines.map(this.pricing.pricedFigures), priced.interState),
      totalCost: cost,
    };

    const settled = hold
      ? null
      : settle(header.totalAmount, this.money.tenders(dto), Boolean(dto.customerId));
    if (settled && !settled.ok) throw new BadRequestException(settled.reason);
    const money = settled?.ok ? settled : null;

    const billNumber =
      !hold && bill.billNumber.startsWith(HOLD_PREFIX)
        ? await nextFyDocumentNumber(
            tx,
            Number(priced.store.id),
            'POS_BILL',
            priced.store.posPrefix || 'POS',
          )
        : bill.billNumber;
    // Only now that the new lines are saved; `clearLines` says why.
    await this.lines.clearLines(tx, bill);
    if (money) {
      if (priced.couponCode)
        await this.promosService.claimCoupon(tx, priced.couponCode);
      await this.money.savePayments(tx, bill.id, shiftId, money.payments, null);
      if (money.khata > 0 && dto.customerId) {
        await postCustomerLedger(tx, {
          customerId: BigInt(dto.customerId),
          entryType: 'DEBIT',
          amount: money.khata,
          paymentMode: 'KHATA_CREDIT',
          referenceType: 'POS_BILL',
          referenceId: bill.id,
          notes: `POS Bill ${billNumber}`,
          createdBy: cashierId,
        });
      }
    }

    return tx.posBill.update({
      where: { id: bill.id },
      data: {
        ...header,
        billNumber,
        shiftId,
        status: hold ? 'HELD' : 'COMPLETED',
        // The invoice date is the day the sale completes, not the day it was put on hold.
        ...(!hold && bill.status === 'HELD' ? { createdAt: new Date() } : {}),
        customerId: dto.customerId ? BigInt(dto.customerId) : null,
        customerName: dto.customerName?.trim() || null,
        customerPhone: dto.customerPhone?.trim() || null,
        buyerGstin: dto.buyerGstin?.trim().toUpperCase() || null,
        placeOfSupplyStateCode: priced.posState,
        couponCode: priced.couponCode,
        paidAmount: money?.paid ?? 0,
        dueAmount: money?.khata ?? 0,
        notes: dto.notes?.trim() || null,
      },
      include: FULL_BILL,
    });
  }

  private openShiftOf(cashierId: number) {
    return this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    });
  }

  private auditView(bill: {
    status: string;
    billNumber: string;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
  }) {
    const { status, billNumber, totalAmount, paidAmount, dueAmount } = bill;
    return { status, billNumber, totalAmount, paidAmount, dueAmount };
  }
}

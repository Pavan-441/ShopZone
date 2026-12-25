import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.service';
import { postCustomerLedger } from '../common/customer-ledger';
import { nextFyDocumentNumber } from '../common/document-numbers';
import { Role } from '../common/enums/role.enum';
import { r2, sumBy } from '../common/money';
import { requireStoreId } from '../common/store-context';
import { assertRecordsInStore } from '../common/store-refs';
import {
  BatchAllocation,
  allocationCost,
  takeBack,
  takeFrom,
} from '../inventory/allocations';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import type { LineOffer } from '../promos/line-offers';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import {
  CloseShiftDto,
  CreatePosBillDto,
  CreatePosCustomerDto,
  ExchangePosBillDto,
  OpenShiftDto,
  PosBillItemInputDto,
} from './dto/pos.dto';
import {
  AppliedPayment,
  Tender,
  headerFigures,
  netByMethod,
  remainingLine,
  settle,
  splitRefund,
} from './pos-money';

const CUSTOMER_ROLES: string[] = [Role.CUSTOMER, Role.B2B_BUYER];

const CUSTOMER_SELECT = {
  id: true,
  name: true,
  businessName: true,
  phone: true,
  email: true,
  gstin: true,
  address: true,
  stateCode: true,
  role: true,
  currentBalance: true,
} as const;

/** A held bill's number: not a GST number, so holding and dropping bills leaves no gaps in the invoice series. */
const HOLD_PREFIX = 'HOLD-';

const FULL_BILL = {
  items: true,
  payments: true,
  shift: { include: { cashier: { select: { id: true, name: true } } } },
} as const;

const NOTES_MAX = 300;

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly gstCalculator: GstCalculatorService,
    private readonly settingsService: SettingsService,
    private readonly promosService: PromosService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async getCurrentShift(cashierId: number) {
    const shift = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
        _count: { select: { bills: true } },
      },
      orderBy: { openedAt: 'desc' },
    });
    if (!shift) return null;

    const cashSum = await this.computeShiftCashTotal(shift.id);
    return {
      ...shift,
      expectedCash: r2(shift.openingCash + cashSum),
    };
  }

  async openShift(cashierId: number, dto: OpenShiftDto, storeId = 1) {
    const existing = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
    });
    if (existing) {
      throw new ConflictException(
        'You already have an open POS shift. Close it before opening a new one.',
      );
    }

    return this.prisma.posShift.create({
      data: {
        storeId: BigInt(storeId),
        cashierId: BigInt(cashierId),
        openingCash: r2(dto.openingCash),
        expectedCash: r2(dto.openingCash),
        status: 'OPEN',
        notes: dto.notes?.trim() || null,
      },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async closeShift(shiftId: number, cashierId: number, dto: CloseShiftDto) {
    const shift = await this.prisma.posShift.findUnique({
      where: { id: BigInt(shiftId) },
    });
    if (!shift) throw new NotFoundException(`Shift #${shiftId} not found`);
    if (Number(shift.cashierId) !== cashierId) {
      throw new BadRequestException(
        'Only the cashier who opened this shift can close it',
      );
    }
    if (shift.status !== 'OPEN') {
      throw new ConflictException('Shift is already closed');
    }

    const cashSales = await this.computeShiftCashTotal(shift.id);
    const expectedCash = r2(shift.openingCash + cashSales);
    const actualCash = r2(dto.actualCash);
    const variance = r2(actualCash - expectedCash);

    const { count } = await this.prisma.posShift.updateMany({
      where: { id: shift.id, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        expectedCash,
        actualCash,
        variance,
        notes: dto.notes?.trim() || shift.notes,
      },
    });
    if (count !== 1) throw new ConflictException('Shift is already closed');
    return this.prisma.posShift.findUniqueOrThrow({
      where: { id: shift.id },
      include: { cashier: { select: { id: true, name: true, email: true } } },
    });
  }

  async lookupProduct(code: string, storeId = 1) {
    const q = code.trim();
    if (!q) return [];
    const products = await this.prisma.product.findMany({
      where: {
        active: true,
        storeId: BigInt(storeId),
        OR: [
          { barcode: { equals: q } },
          { sku: { equals: q } },
          { name: { contains: q } },
        ],
      },
      take: 20,
      orderBy: { name: 'asc' },
    });
    const stockMap = await this.inventoryService.getAvailableStockMap(
      products.map((p) => p.id),
    );
    return products.map((p) => ({
      ...p,
      availableStock: stockMap.get(Number(p.id)) ?? 0,
    }));
  }

  async searchCustomers(query = '', storeId = 1) {
    const q = query.trim();
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
        ...(q
          ? {
              OR: [
                { businessName: { contains: q } },
                { name: { contains: q } },
                { phone: { contains: q } },
                { gstin: { contains: q } },
              ],
            }
          : {}),
      },
      select: CUSTOMER_SELECT,
      orderBy: [{ businessName: 'asc' }, { name: 'asc' }],
      take: 30,
    });
    return users.map((u) => ({ ...u, id: Number(u.id) }));
  }

  async createCustomer(dto: CreatePosCustomerDto, storeId = 1) {
    const email = dto.email?.trim().toLowerCase() || null;
    await this.assertEmailFree(email);
    const created = await this.prisma.user.create({
      data: {
        ...this.customerFields(dto),
        storeId: BigInt(storeId),
        email,
        currentBalance: 0,
        active: true,
      },
      select: CUSTOMER_SELECT,
    });
    return { ...created, id: Number(created.id) };
  }

  /**
   * Changes a customer's profile. Only customers: a staff or owner id is answered as "not found", because this route
   * rewrites the role and email. The email of a customer who has a password is their sign-in, so the counter cannot
   * change it (whoever controls that email can reset the password).
   */
  async updateCustomer(id: number, dto: CreatePosCustomerDto, storeId = 1) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: BigInt(id),
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
      },
    });
    if (!existing) throw new NotFoundException(`Customer #${id} not found`);

    const email =
      dto.email === undefined
        ? existing.email
        : dto.email.trim().toLowerCase() || null;
    if (email !== existing.email) {
      if (existing.password) {
        throw new ForbiddenException(
          'This customer signs in with their email; only they can change it',
        );
      }
      await this.assertEmailFree(email, existing.id);
    }

    const updated = await this.prisma.user.update({
      where: { id: existing.id },
      data: { ...this.customerFields(dto), email },
      select: CUSTOMER_SELECT,
    });
    return { ...updated, id: Number(updated.id) };
  }

  private customerFields(dto: CreatePosCustomerDto) {
    const isWholesale = Boolean(dto.isWholesale);
    const gstin = dto.gstin?.trim().toUpperCase() || null;
    if (isWholesale && !gstin) {
      throw new BadRequestException(
        'GSTIN is required for wholesale shop profiles',
      );
    }
    return {
      name: dto.name.trim(),
      businessName: dto.businessName?.trim() || null,
      phone: dto.phone.trim(),
      gstin,
      address: dto.address?.trim() || null,
      stateCode: dto.stateCode?.trim() || '36',
      role: isWholesale ? Role.B2B_BUYER : Role.CUSTOMER,
    };
  }

  private async assertEmailFree(
    email: string | null,
    exceptId?: bigint,
  ): Promise<void> {
    if (!email) return;
    const taken = await this.prisma.user.findFirst({
      where: { email, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (taken)
      throw new ConflictException('A profile with this email already exists');
  }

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

  /** The figures `createBill` would store for this input, for the counter screen to show and collect. */
  async quote(dto: CreatePosBillDto, storeId = 1) {
    const priced = await this.priceBill(dto, storeId);
    return {
      lines: priced.lines.map((line) => ({
        productId: Number(line.product.id),
        offerDiscount: line.offer.discount,
        offerLabel: line.offer.label,
      })),
      couponCode: priced.couponCode,
      couponDiscount: priced.couponDiscount,
      ...headerFigures(priced.lines.map(this.pricedFigures), priced.interState),
    };
  }

  async createBill(cashierId: number, dto: CreatePosBillDto, storeId = 1) {
    const shift = await this.openShiftOf(cashierId);
    if (!shift) {
      throw new ConflictException(
        'No open POS shift. Open a shift before creating bills.',
      );
    }
    await this.assertCustomer(dto.customerId);
    const priced = await this.priceBill(dto, storeId);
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
    await this.assertCustomer(dto.customerId);
    const priced = await this.priceBill(dto, storeId);
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockBill(tx, billId);
      if (existing.status !== 'HELD') {
        throw new ConflictException('Only HELD bills can be completed');
      }
      await this.clearLines(tx, existing.id);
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
    await this.assertCustomer(dto.customerId);
    const seen = await this.prisma.posBill.findUnique({
      where: { id: BigInt(billId) },
    });
    if (!seen) throw new NotFoundException(`POS Bill #${billId} not found`);
    const heldCoupon = seen.status === 'COMPLETED' ? seen.couponCode : null;
    const priced = await this.priceBill(dto, storeId, heldCoupon);

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockBill(tx, billId);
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
        await this.restoreItems(
          tx,
          existing,
          'ORDER_CANCEL_RESTORE',
          `Edit of ${existing.billNumber}`,
          cashierId,
        );
        await this.reverseKhata(
          tx,
          existing,
          `Edit of ${existing.billNumber}`,
          cashierId,
        );
        if (existing.couponCode)
          await this.promosService.releaseCoupon(tx, existing.couponCode);
      }
      await this.clearLines(tx, existing.id);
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
      const bill = await this.lockBill(tx, billId);
      if (bill.status === 'VOIDED')
        throw new ConflictException('Bill is already voided');
      if (bill.status !== 'HELD' && bill.status !== 'COMPLETED') {
        throw new ConflictException(`Cannot void a ${bill.status} bill`);
      }

      if (bill.status === 'COMPLETED') {
        await this.restoreItems(
          tx,
          bill,
          'ORDER_CANCEL_RESTORE',
          reason?.trim()
            ? `POS void: ${reason.trim()}`
            : `POS bill ${bill.billNumber} voided`,
          cashierId,
        );
        await this.reverseKhata(
          tx,
          bill,
          `POS bill ${bill.billNumber} voided`,
          cashierId,
        );
        const refunds = [...netByMethod(bill.payments)]
          .filter(([method, amount]) => method !== 'KHATA_CREDIT' && amount > 0)
          .map(([method, amount]) => ({ method, amount: -amount }));
        await this.savePayments(
          tx,
          bill.id,
          await this.moneyShift(tx, bill, cashierId, refunds),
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
    const priced = await this.priceBill(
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
      const bill = await this.lockBill(tx, billId);
      if (bill.status !== 'COMPLETED') {
        throw new ConflictException(
          `Only COMPLETED bills can be exchanged (current: ${bill.status})`,
        );
      }

      let returnCredit = 0;
      for (const [productId, qty] of returns) {
        returnCredit = r2(
          returnCredit +
            (await this.takeBackProduct(tx, bill, productId, qty, cashierId)),
        );
      }
      await this.sellLines(tx, bill.id, priced.lines, cashierId);

      const lines = await tx.posBillItem.findMany({
        where: { posBillId: bill.id },
      });
      const header = headerFigures(
        lines.map((l) => ({ ...l, cost: l.unitCost * l.qty })),
        priced.interState,
      );
      const netDifference = r2(header.totalAmount - bill.totalAmount);
      const newItemsTotal = sumBy(priced.lines, (l) => l.tax.lineTotal);
      const money = this.exchangeMoney(netDifference, bill, dto);
      const shiftId = await this.moneyShift(
        tx,
        bill,
        cashierId,
        money.payments,
      );
      await this.savePayments(tx, bill.id, shiftId, money.payments, 'Exchange');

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

      const onKhata = r2(this.khataOn(bill) + khataDelta);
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

  /** The payment rows an exchange adds: money collected, or (as negative amounts) money given back. */
  private exchangeMoney(
    netDifference: number,
    bill: LockedBill,
    dto: ExchangePosBillDto,
  ): {
    payments: ReadonlyArray<
      Pick<AppliedPayment, 'method' | 'amount'> & Partial<AppliedPayment>
    >;
    change: number;
  } {
    const hasCustomer = bill.customerId !== null;
    if (netDifference > 0) {
      const settled = settle(netDifference, this.tenders(dto), hasCustomer);
      if (!settled.ok) throw new BadRequestException(settled.reason);
      return { payments: settled.payments, change: settled.change };
    }
    const method = dto.refundMethod ?? 'CASH';
    if (netDifference < 0 && method === 'KHATA_CREDIT' && !hasCustomer) {
      throw new BadRequestException(
        'Only a saved customer can be refunded to khata',
      );
    }
    const parts =
      netDifference < 0
        ? splitRefund(-netDifference, this.khataOn(bill), method)
        : [];
    return {
      payments: parts.map((p) => ({ method: p.method, amount: -p.amount })),
      change: 0,
    };
  }

  private tenders(dto: { payments?: CreatePosBillDto['payments'] }): Tender[] {
    return (dto.payments ?? []).map((p) => ({
      method: p.method,
      amount: p.amount,
      referenceNo: p.referenceNo,
    }));
  }

  private khataOn(bill: {
    payments: ReadonlyArray<{ method: string; amount: number }>;
  }): number {
    return netByMethod(bill.payments).get('KHATA_CREDIT') ?? 0;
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

  /** The customer on a bill (whose khata may be charged) must be one of this store's own customers. */
  private async assertCustomer(customerId: number | undefined): Promise<void> {
    if (!customerId) return;
    await assertRecordsInStore('Customer', [customerId], (ids) =>
      this.prisma.user.count({
        where: { id: { in: ids }, role: { in: CUSTOMER_ROLES } },
      }),
    );
  }

  private openShiftOf(cashierId: number) {
    return this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    });
  }

  /** Loads a bill with its row locked, so only one void, edit or exchange of it can run at a time. */
  private async lockBill(tx: StoreTransaction, billId: number) {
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

  /** Works out rates, the best offer per line, coupon and GST for a bill. Reads only. */
  private async priceBill(
    dto: Pick<
      CreatePosBillDto,
      'items' | 'customerId' | 'placeOfSupplyStateCode' | 'couponCode'
    >,
    storeId: number,
    claimedCoupon: string | null = null,
  ) {
    const ids = [...new Set(dto.items.map((i) => BigInt(i.productId)))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, active: true },
    });
    const byId = new Map(products.map((p) => [Number(p.id), p]));
    const store = await this.settingsService.get(storeId);
    const posState = dto.placeOfSupplyStateCode?.trim() || store.stateCode;

    const wanted = dto.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product)
        throw new NotFoundException(
          `Product #${item.productId} not found or inactive`,
        );
      return {
        product,
        ...this.rateFor(item, product, Boolean(dto.customerId)),
        manualDiscount: r2(item.discountAmount ?? 0),
      };
    });
    const offers = await this.promosService.lineOffers(
      wanted.map((w) => ({
        productId: Number(w.product.id),
        category: w.product.category,
        unitPrice: w.unitPrice,
        quantity: w.quantity,
      })),
      'POS',
    );
    const discounted = wanted.map((w, idx) => ({ ...w, offer: offers[idx] }));
    const gross = sumBy(discounted, (l) =>
      Math.max(
        0,
        l.unitPrice * l.quantity - l.manualDiscount - l.offer.discount,
      ),
    );

    const code = dto.couponCode?.trim().toUpperCase();
    const coupon = code
      ? await this.promosService.validateCoupon(
          { code, orderAmount: gross, channel: 'POS' },
          { alreadyClaimed: claimedCoupon === code },
        )
      : null;
    const tax = this.gstCalculator.calculateInvoice(
      discounted.map((l) => ({
        productId: Number(l.product.id),
        unitPrice: l.unitPrice,
        quantity: l.quantity,
        gstRate: l.product.gstRate ?? 0,
        taxInclusive: l.product.taxInclusive ?? true,
        lineDiscount: r2(l.manualDiscount + l.offer.discount),
      })),
      store.stateCode,
      posState,
      coupon?.discountAmount ?? 0,
    );
    return {
      store,
      posState,
      interState: tax.isInterState,
      couponCode: coupon?.coupon.code ?? null,
      couponDiscount: coupon?.discountAmount ?? 0,
      lines: discounted.map((l, idx) => ({ ...l, tax: tax.lines[idx] })),
    };
  }

  /**
   * Quantity in base units and the rate per base unit. With no rate sent, a walk-in sale is charged MRP and a saved
   * customer the selling price.
   */
  private rateFor(
    item: PosBillItemInputDto,
    product: { conversionFactor: number; mrp: number | null; price: number },
    hasCustomer: boolean,
  ): { quantity: number; unitPrice: number } {
    const factor =
      item.unitMode === 'SECONDARY' && product.conversionFactor > 1
        ? product.conversionFactor
        : 1;
    const defaultRate =
      !hasCustomer && product.mrp !== null && product.mrp > 0
        ? product.mrp
        : product.price;
    return {
      quantity: item.qty * factor,
      unitPrice:
        item.unitPrice === undefined
          ? defaultRate
          : Math.round((item.unitPrice / factor) * 10000) / 10000,
    };
  }

  private readonly pricedFigures = (line: {
    tax: {
      discountAmount: number;
      taxableAmount: number;
      taxAmount: number;
      lineTotal: number;
    };
  }) => ({
    discountAmount: line.tax.discountAmount,
    taxableAmount: line.tax.taxableAmount,
    taxAmount: line.tax.taxAmount,
    lineTotal: line.tax.lineTotal,
    cost: 0,
  });

  /**
   * Fills a bill's row from priced lines: held (no stock, money or GST number moves) or completed (all of them do). The bill
   * must be new, or already cleared of its earlier lines and effects.
   */
  private async writeBill(
    tx: StoreTransaction,
    bill: { id: bigint; billNumber: string; status: string },
    dto: CreatePosBillDto,
    priced: PricedBill,
    cashierId: number,
    shiftId: bigint,
  ) {
    const hold = Boolean(dto.hold);
    const cost = hold
      ? await this.saveHeldLines(tx, bill.id, priced.lines)
      : await this.sellLines(tx, bill.id, priced.lines, cashierId);
    const header = {
      ...headerFigures(priced.lines.map(this.pricedFigures), priced.interState),
      totalCost: cost,
    };

    const settled = hold
      ? null
      : settle(header.totalAmount, this.tenders(dto), Boolean(dto.customerId));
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
    if (money) {
      if (priced.couponCode)
        await this.promosService.claimCoupon(tx, priced.couponCode);
      await this.savePayments(tx, bill.id, shiftId, money.payments, null);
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

  private async saveHeldLines(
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
  private async sellLines(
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

  private async clearLines(
    tx: StoreTransaction,
    billId: bigint,
  ): Promise<void> {
    await tx.posBillItem.deleteMany({ where: { posBillId: billId } });
    await tx.posPayment.deleteMany({ where: { posBillId: billId } });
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

  private async restoreItems(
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
  private async takeBackProduct(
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

  private async reverseKhata(
    tx: StoreTransaction,
    bill: LockedBill,
    notes: string,
    cashierId: number,
  ): Promise<void> {
    const onKhata = this.khataOn(bill);
    if (onKhata === 0 || !bill.customerId) return;
    await postCustomerLedger(tx, {
      customerId: bill.customerId,
      entryType: onKhata > 0 ? 'CREDIT' : 'DEBIT',
      amount: Math.abs(onKhata),
      paymentMode: 'KHATA_CREDIT',
      referenceType: 'POS_BILL',
      referenceId: bill.id,
      notes,
      createdBy: cashierId,
    });
  }

  /** The shift whose drawer pays out or takes in this money: the bill's own while it is open, else the caller's. */
  private async moneyShift(
    tx: StoreTransaction,
    bill: LockedBill,
    cashierId: number,
    payments: ReadonlyArray<{ method: string }>,
  ): Promise<bigint | null> {
    if (bill.shift.status === 'OPEN') return bill.shiftId;
    const own = await tx.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    });
    if (!own && payments.some((p) => p.method === 'CASH')) {
      throw new ConflictException(
        'Open a POS shift first: cash for this bill has to come from or go into a drawer.',
      );
    }
    return own?.id ?? null;
  }

  private async savePayments(
    tx: StoreTransaction,
    billId: bigint,
    shiftId: bigint | null,
    payments: ReadonlyArray<{
      method: string;
      amount: number;
      tendered?: number | null;
      referenceNo?: string | null;
    }>,
    defaultReference: string | null,
  ): Promise<void> {
    if (payments.length === 0) return;
    // Older payments have no shift of their own; fix them to their bill's shift before adding money from another one.
    const bill = await tx.posBill.findUniqueOrThrow({
      where: { id: billId },
      select: { shiftId: true },
    });
    await tx.posPayment.updateMany({
      where: { posBillId: billId, shiftId: null },
      data: { shiftId: bill.shiftId },
    });
    await tx.posPayment.createMany({
      data: payments.map((p) => ({
        posBillId: billId,
        method: p.method,
        amount: p.amount,
        tenderedAmount: p.tendered ?? null,
        referenceNo: p.referenceNo ?? defaultReference,
        shiftId,
      })),
    });
  }

  /**
   * Cash that should be in the drawer besides the opening amount: cash applied to bills (change is not counted), less cash
   * given back, plus khata collected in cash during the shift.
   */
  private async computeShiftCashTotal(shiftId: bigint): Promise<number> {
    const [payments, receipts] = await Promise.all([
      this.prisma.posPayment.findMany({
        where: {
          method: 'CASH',
          OR: [
            { shiftId },
            { shiftId: null, posBill: { shiftId, status: 'COMPLETED' } },
          ],
        },
        select: { amount: true },
      }),
      this.prisma.partyLedger.findMany({
        where: {
          shiftId,
          partyType: 'CUSTOMER',
          entryType: 'CREDIT',
          paymentMode: 'CASH',
        },
        select: { amount: true },
      }),
    ]);
    return sumBy([...payments, ...receipts], (row) => row.amount);
  }
}

const LOCKED_BILL = {
  items: {
    include: { allocations: { orderBy: { id: 'asc' } } },
    orderBy: { id: 'asc' },
  },
  payments: true,
  shift: { select: { status: true } },
} as const;

type LockedBill = Awaited<ReturnType<PosService['lockBill']>>;
type PricedBill = Awaited<ReturnType<PosService['priceBill']>>;
type PricedLine = PricedBill['lines'][number] & { readonly offer: LineOffer };

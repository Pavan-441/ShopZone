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
import { InventoryService } from '../inventory/inventory.service';
import { assertRecordsInStore } from '../common/store-refs';
import { PrismaService } from '../prisma/prisma.service';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import { CloseShiftDto, CreatePosBillDto, CreatePosCustomerDto, OpenShiftDto } from './dto/pos.dto';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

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
      throw new ConflictException('You already have an open POS shift. Close it before opening a new one.');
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
    const shift = await this.prisma.posShift.findUnique({ where: { id: BigInt(shiftId) } });
    if (!shift) throw new NotFoundException(`Shift #${shiftId} not found`);
    if (Number(shift.cashierId) !== cashierId) {
      throw new BadRequestException('Only the cashier who opened this shift can close it');
    }
    if (shift.status !== 'OPEN') {
      throw new ConflictException('Shift is already closed');
    }

    const cashSales = await this.computeShiftCashTotal(shift.id);
    const expectedCash = r2(shift.openingCash + cashSales);
    const actualCash = r2(dto.actualCash);
    const variance = r2(actualCash - expectedCash);

    return this.prisma.posShift.update({
      where: { id: shift.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        expectedCash,
        actualCash,
        variance,
        notes: dto.notes?.trim() || shift.notes,
      },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
      },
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
    const stockMap = await this.inventoryService.getAvailableStockMap(products.map((p) => p.id));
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
        role: { in: ['CUSTOMER', 'B2B_BUYER'] },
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
      select: {
        id: true,
        name: true,
        businessName: true,
        phone: true,
        email: true,
        gstin: true,
        address: true,
        stateCode: true,
        role: true,
        creditLimit: true,
        currentBalance: true,
      },
      orderBy: [{ businessName: 'asc' }, { name: 'asc' }],
      take: 30,
    });
    return users.map((u) => ({
      ...u,
      id: Number(u.id),
      availableCredit: r2(u.creditLimit - u.currentBalance),
    }));
  }

  async createCustomer(dto: CreatePosCustomerDto, storeId = 1) {
    const isWholesale = Boolean(dto.isWholesale);
    const gstin = dto.gstin?.trim().toUpperCase() || null;
    if (isWholesale && !gstin) {
      throw new BadRequestException('GSTIN is required for wholesale shop profiles');
    }

    const email = dto.email?.trim().toLowerCase() || null;
    if (email) {
      const existingEmail = await this.prisma.user.findFirst({ where: { email } });
      if (existingEmail) {
        throw new ConflictException(`A profile with email ${email} already exists`);
      }
    }

    const created = await this.prisma.user.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        businessName: dto.businessName?.trim() || null,
        phone: dto.phone.trim(),
        email,
        gstin,
        address: dto.address?.trim() || null,
        stateCode: dto.stateCode?.trim() || '36',
        role: isWholesale ? 'B2B_BUYER' : 'CUSTOMER',
        creditLimit: r2(dto.creditLimit ?? 0),
        currentBalance: 0,
        active: true,
      },
      select: {
        id: true,
        name: true,
        businessName: true,
        phone: true,
        email: true,
        gstin: true,
        address: true,
        stateCode: true,
        role: true,
        creditLimit: true,
        currentBalance: true,
      },
    });

    return {
      ...created,
      id: Number(created.id),
      availableCredit: r2(created.creditLimit - created.currentBalance),
    };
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
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getBill(id: number) {
    const bill = await this.prisma.posBill.findUnique({
      where: { id: BigInt(id) },
      include: {
        items: true,
        payments: true,
        shift: { include: { cashier: { select: { id: true, name: true } } } },
      },
    });
    if (!bill) throw new NotFoundException(`POS Bill #${id} not found`);
    return bill;
  }

  async createBill(cashierId: number, dto: CreatePosBillDto) {
    const shift = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
    });
    if (!shift) {
      throw new ConflictException('No open POS shift. Open a shift before creating bills.');
    }

    return this.persistBill(cashierId, shift.id, dto);
  }

  async completeHeldBill(billId: number, cashierId: number, dto: CreatePosBillDto) {
    const existing = await this.prisma.posBill.findUnique({ where: { id: BigInt(billId) } });
    if (!existing) throw new NotFoundException(`POS Bill #${billId} not found`);
    if (existing.status !== 'HELD') {
      throw new ConflictException('Only HELD bills can be completed');
    }

    const shift = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
    });
    if (!shift) {
      throw new ConflictException('No open POS shift.');
    }

    return this.persistBill(cashierId, shift.id, { ...dto, hold: false }, existing.id);
  }

  async updateBill(billId: number, cashierId: number, dto: CreatePosBillDto, storeId = 1) {
    const existing = await this.prisma.posBill.findUnique({
      where: { id: BigInt(billId) },
      include: { items: true, payments: true },
    });
    if (!existing) throw new NotFoundException(`POS Bill #${billId} not found`);
    if (Number(existing.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: POS bill belongs to another store');
    }
    if (existing.status === 'VOIDED' || existing.status === 'RETURNED') {
      throw new ConflictException(`Cannot edit a ${existing.status} bill`);
    }

    return this.persistBill(cashierId, existing.shiftId, dto, undefined, existing);
  }

  async voidBill(billId: number, cashierId: number, reason?: string, storeId = 1) {
    const bill = await this.prisma.posBill.findUnique({
      where: { id: BigInt(billId) },
      include: { items: true },
    });
    if (!bill) throw new NotFoundException(`POS Bill #${billId} not found`);
    if (Number(bill.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: POS bill belongs to another store');
    }
    if (bill.status === 'VOIDED') {
      throw new ConflictException('Bill is already voided');
    }

    return this.prisma.$transaction(async (tx) => {
      if (bill.status === 'COMPLETED') {
        for (const item of bill.items) {
          if (!item.batchId) continue;
          const batch = await tx.productBatch.findUnique({ where: { id: item.batchId } });
          if (!batch) continue;
          const nextAvail = batch.availableQty + item.qty;
          await tx.productBatch.update({
            where: { id: batch.id },
            data: { availableQty: nextAvail, status: 'ACTIVE' },
          });
          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              batchId: batch.id,
              movementType: 'ORDER_CANCEL_RESTORE',
              qtyDelta: item.qty,
              balanceAfter: nextAvail,
              referenceType: 'POS_BILL',
              referenceId: bill.id,
              notes: reason ? `POS Void: ${reason}` : `POS Bill ${bill.billNumber} voided`,
              performedBy: BigInt(cashierId),
            },
          });
        }
      }

      const voided = await tx.posBill.update({
        where: { id: bill.id },
        data: {
          status: 'VOIDED',
          notes: reason?.trim() || bill.notes,
        },
        include: { items: true, payments: true },
      });

      await this.audit?.log({
        actorId: cashierId,
        action: 'POS_BILL_VOID',
        entityType: 'POS_BILL',
        entityId: bill.id,
        before: { status: bill.status, billNumber: bill.billNumber, totalAmount: bill.totalAmount },
        after: { status: voided.status, reason: reason?.trim() ?? null },
      });

      return voided;
    });
  }

  private async persistBill(
    cashierId: number,
    shiftId: bigint,
    dto: CreatePosBillDto,
    replaceHeldBillId?: bigint,
    editExistingBill?: {
      id: bigint;
      billNumber: string;
      status: string;
      customerId: bigint | null;
      items: Array<{ productId: bigint; batchId: bigint | null; qty: number }>;
      payments: Array<{ method: string; amount: number }>;
    },
  ) {
    const productIds = [...new Set(dto.items.map((i) => BigInt(i.productId)))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, active: true },
    });
    const productMap = new Map(products.map((p) => [Number(p.id), p]));

    for (const item of dto.items) {
      if (!productMap.has(item.productId)) {
        throw new NotFoundException(`Product #${item.productId} not found or inactive`);
      }
    }

    const shift = await this.prisma.posShift.findUnique({
      where: { id: shiftId },
      select: { storeId: true },
    });
    const storeId = Number(shift?.storeId ?? 1);
    const store = await this.settingsService.get(storeId);
    const posState = dto.placeOfSupplyStateCode?.trim() || store.stateCode;

    const resolveLine = (i: CreatePosBillDto['items'][number]) => {
      const prod = productMap.get(i.productId)!;
      const cf =
        i.unitMode === 'SECONDARY' && (prod.conversionFactor ?? 1) > 1
          ? prod.conversionFactor
          : 1;
      const effectiveQty = i.qty * cf;
      const effectiveUnitRate =
        i.unitPrice !== undefined
          ? cf > 1
            ? Math.round((i.unitPrice / cf) * 10000) / 10000
            : i.unitPrice
          : prod.price;
      return { prod, effectiveQty, effectiveUnitRate };
    };

    const grossSubtotal = r2(
      dto.items.reduce((sum, i) => {
        const { effectiveQty, effectiveUnitRate } = resolveLine(i);
        return sum + effectiveUnitRate * effectiveQty - (i.discountAmount ?? 0);
      }, 0),
    );

    let couponDiscount = 0;
    let appliedCouponCode: string | null = null;
    if (dto.couponCode?.trim()) {
      const res = await this.promosService.validateCoupon({
        code: dto.couponCode.trim(),
        orderAmount: grossSubtotal,
        channel: 'POS',
      });
      couponDiscount = res.discountAmount;
      appliedCouponCode = res.coupon.code;
    }

    const taxSummary = this.gstCalculator.calculateInvoice(
      dto.items.map((i) => {
        const { prod, effectiveQty, effectiveUnitRate } = resolveLine(i);
        return {
          productId: i.productId,
          unitPrice: effectiveUnitRate,
          quantity: effectiveQty,
          gstRate: prod.gstRate ?? 0,
          taxInclusive: prod.taxInclusive ?? true,
          lineDiscount: i.discountAmount ?? 0,
        };
      }),
      store.stateCode,
      posState,
      couponDiscount,
    );

    // The customer on a bill (whose credit account may be charged) must be one of this store's own.
    if (dto.customerId) {
      await assertRecordsInStore('Customer', [dto.customerId], (ids) => this.prisma.user.count({ where: { id: { in: ids } } }));
    }
    const isHold = Boolean(dto.hold);
    const rawPayments = dto.payments ?? [];
    const immediatePaid = r2(
      rawPayments.filter((p) => p.method.toUpperCase() !== 'KHATA_CREDIT').reduce((s, p) => s + p.amount, 0),
    );
    const explicitKhata = r2(
      rawPayments.filter((p) => p.method.toUpperCase() === 'KHATA_CREDIT').reduce((s, p) => s + p.amount, 0),
    );
    const totalTendered = r2(immediatePaid + explicitKhata);
    let autoBaaki = 0;

    if (!isHold && totalTendered + 0.01 < taxSummary.totalAmount) {
      if (!dto.customerId) {
        throw new BadRequestException(
          `Paid amount (${totalTendered}) is less than bill total (${taxSummary.totalAmount}). Select a customer/shop profile for Baaki (Khata).`,
        );
      }
      autoBaaki = r2(taxSummary.totalAmount - totalTendered);
    }

    const payments = [
      ...rawPayments,
      ...(autoBaaki > 0 ? [{ method: 'KHATA_CREDIT', amount: autoBaaki, referenceNo: 'Auto Baaki' }] : []),
    ];
    const billPaidAmount = isHold ? 0 : r2(Math.min(immediatePaid, taxSummary.totalAmount));
    const billDueAmount = isHold ? 0 : r2(explicitKhata + autoBaaki);

    return this.prisma.$transaction(async (tx) => {
      if (replaceHeldBillId) {
        await tx.posBill.delete({ where: { id: replaceHeldBillId } });
      }

      if (editExistingBill) {
        if (editExistingBill.status === 'COMPLETED') {
          for (const oldItem of editExistingBill.items) {
            if (!oldItem.batchId) continue;
            const batch = await tx.productBatch.findUnique({ where: { id: oldItem.batchId } });
            if (!batch) continue;
            const nextAvail = batch.availableQty + oldItem.qty;
            await tx.productBatch.update({
              where: { id: batch.id },
              data: { availableQty: nextAvail, status: 'ACTIVE' },
            });
            await tx.stockMovement.create({
              data: {
                productId: oldItem.productId,
                batchId: batch.id,
                movementType: 'ORDER_CANCEL_RESTORE',
                qtyDelta: oldItem.qty,
                balanceAfter: nextAvail,
                referenceType: 'POS_BILL',
                referenceId: editExistingBill.id,
                notes: `POS Edit restore for ${editExistingBill.billNumber}`,
                performedBy: BigInt(cashierId),
              },
            });
          }

          const oldKhata = r2(
            editExistingBill.payments
              .filter((p) => p.method === 'KHATA_CREDIT')
              .reduce((s, p) => s + p.amount, 0),
          );
          if (oldKhata > 0 && editExistingBill.customerId) {
            const oldCust = await tx.user.findUnique({ where: { id: editExistingBill.customerId } });
            if (oldCust) {
              const reversedBal = r2(oldCust.currentBalance - oldKhata);
              await tx.user.update({ where: { id: oldCust.id }, data: { currentBalance: reversedBal } });
              await tx.partyLedger.create({
                data: {
                  partyType: 'CUSTOMER',
                  partyId: oldCust.id,
                  entryType: 'CREDIT',
                  amount: oldKhata,
                  balanceAfter: reversedBal,
                  paymentMode: 'KHATA_CREDIT',
                  referenceType: 'POS_BILL',
                  referenceId: editExistingBill.id,
                  notes: `POS Edit reversal for ${editExistingBill.billNumber}`,
                  createdBy: BigInt(cashierId),
                },
              });
            }
          }
        }
        await tx.posBillItem.deleteMany({ where: { posBillId: editExistingBill.id } });
        await tx.posPayment.deleteMany({ where: { posBillId: editExistingBill.id } });
      }

      const year = new Date().getFullYear();
      const seq = await tx.posBill.count();
      const billNumber = editExistingBill?.billNumber ?? `${store.posPrefix || 'POS'}-${year}-${String(seq + 1).padStart(5, '0')}`;
      const verificationHash = crypto.randomBytes(16).toString('hex');

      const billData = {
        customerId: dto.customerId ? BigInt(dto.customerId) : null,
        customerName: dto.customerName?.trim() || null,
        customerPhone: dto.customerPhone?.trim() || null,
        buyerGstin: dto.buyerGstin?.trim().toUpperCase() || null,
        placeOfSupplyStateCode: posState,
        status: isHold ? 'HELD' : 'COMPLETED',
        subtotal: taxSummary.subtotalAmount,
        discountAmount: taxSummary.discountAmount,
        couponCode: appliedCouponCode,
        cgstAmount: taxSummary.cgstAmount,
        sgstAmount: taxSummary.sgstAmount,
        igstAmount: taxSummary.igstAmount,
        roundOff: taxSummary.roundOff,
        totalAmount: taxSummary.totalAmount,
        paidAmount: billPaidAmount,
        dueAmount: billDueAmount,
        totalCost: 0,
        notes: dto.notes?.trim() || null,
      };

      const bill = editExistingBill
        ? await tx.posBill.update({ where: { id: editExistingBill.id }, data: billData })
        : await tx.posBill.create({
            data: {
              ...billData,
              storeId: BigInt(storeId),
              billNumber,
              shiftId,
              verificationHash,
            },
          });

      let fefoMap = new Map<number, { costPriceSnapshot: number; allocations: Array<{ batchId: bigint; quantity: number; unitCost: number }> }>();
      if (!isHold) {
        fefoMap = await this.inventoryService.allocateFefo(
          tx,
          dto.items.map((i) => {
            const { prod, effectiveQty } = resolveLine(i);
            return {
              productId: i.productId,
              productName: prod.name || `Product #${i.productId}`,
              quantity: effectiveQty,
            };
          }),
          bill.id,
          cashierId,
          { movementType: 'POS_SALE', referenceType: 'POS_BILL' },
        );
      }

      let totalCost = 0;
      for (let idx = 0; idx < dto.items.length; idx++) {
        const input = dto.items[idx];
        const { prod, effectiveQty, effectiveUnitRate } = resolveLine(input);
        const taxLine = taxSummary.lines[idx];
        const alloc = fefoMap.get(input.productId);
        const unitCost = alloc?.costPriceSnapshot ?? 0;
        const primaryBatchId = alloc?.allocations[0]?.batchId ?? null;
        totalCost += unitCost * effectiveQty;

        await tx.posBillItem.create({
          data: {
            posBillId: bill.id,
            productId: prod.id,
            batchId: primaryBatchId,
            productName: prod.name || `Product #${input.productId}`,
            hsnCode: prod.hsnCode || null,
            qty: effectiveQty,
            mrp: prod.mrp ?? null,
            unitPrice: effectiveUnitRate,
            discountAmount: taxLine.discountAmount,
            gstRate: prod.gstRate ?? 0,
            taxableAmount: taxLine.taxableAmount,
            taxAmount: taxLine.taxAmount,
            lineTotal: taxLine.lineTotal,
            unitCost,
          },
        });
      }

      if (!isHold && payments.length > 0) {
        let khataAmount = 0;
        for (const p of payments) {
          const method = p.method.toUpperCase();
          if (method === 'KHATA_CREDIT') {
            khataAmount = r2(khataAmount + p.amount);
          }
          await tx.posPayment.create({
            data: {
              posBillId: bill.id,
              method,
              amount: r2(p.amount),
              referenceNo: p.referenceNo?.trim() || null,
            },
          });
        }

        if (khataAmount > 0) {
          if (!dto.customerId) {
            throw new BadRequestException('customerId is required for KHATA_CREDIT payment');
          }
          const customer = await tx.user.findUnique({ where: { id: BigInt(dto.customerId) } });
          if (!customer) {
            throw new NotFoundException(`Customer #${dto.customerId} not found`);
          }
          if (customer.creditLimit > 0 && customer.currentBalance + khataAmount > customer.creditLimit + 0.01) {
            const avail = r2(Math.max(0, customer.creditLimit - customer.currentBalance));
            throw new BadRequestException(
              `Khata credit limit exceeded for ${customer.name} (Available: ${avail})`,
            );
          }
          const nextBalance = r2(customer.currentBalance + khataAmount);
          await tx.user.update({
            where: { id: customer.id },
            data: { currentBalance: nextBalance },
          });
          await tx.partyLedger.create({
            data: {
              storeId: BigInt(storeId),
              partyType: 'CUSTOMER',
              partyId: customer.id,
              entryType: 'DEBIT',
              amount: khataAmount,
              balanceAfter: nextBalance,
              paymentMode: 'KHATA_CREDIT',
              referenceType: 'POS_BILL',
              referenceId: bill.id,
              notes: `POS Bill ${billNumber}`,
              createdBy: BigInt(cashierId),
            },
          });
        }
      }

      if (!isHold && appliedCouponCode) {
        await tx.coupon.updateMany({
          where: { code: appliedCouponCode },
          data: { usedCount: { increment: 1 } },
        });
      }

      return tx.posBill.update({
        where: { id: bill.id },
        data: { totalCost: r2(totalCost) },
        include: {
          items: true,
          payments: true,
          shift: { include: { cashier: { select: { id: true, name: true } } } },
        },
      });
    });
  }

  private async computeShiftCashTotal(shiftId: bigint): Promise<number> {
    const bills = await this.prisma.posBill.findMany({
      where: { shiftId, status: 'COMPLETED' },
      include: { payments: { where: { method: 'CASH' } } },
    });
    let total = 0;
    for (const b of bills) {
      for (const p of b.payments) {
        total += p.amount;
      }
    }
    return r2(total);
  }
}

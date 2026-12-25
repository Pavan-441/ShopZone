import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { assertRecordsInStore } from '../common/store-refs';
import { r2 } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CreatePurchaseBillDto, CreatePurchaseOrderDto } from './dto/purchase.dto';

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  listOrders(storeId = 1) {
    return this.prisma.purchaseOrder.findMany({
      where: { supplier: { storeId: BigInt(storeId) } },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createOrder(dto: CreatePurchaseOrderDto, userId?: number) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, active: true } });
    if (!supplier) throw new NotFoundException(`Supplier not found with ID ${dto.supplierId}`);

    // The products on the order must be this store's own.
    await assertRecordsInStore('Product', dto.items.map((i) => i.productId), (ids) =>
      this.prisma.product.count({ where: { id: { in: ids } } }),
    );

    const totalEstimated = dto.items.reduce((s, i) => s + i.orderedQty * i.expectedRate, 0);
    const poNumber = `PO-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    return this.prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: supplier.id,
        status: 'DRAFT',
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
        notes: dto.notes?.trim() || null,
        totalEstimated: Math.round(totalEstimated * 100) / 100,
        createdBy: userId ? BigInt(userId) : null,
        items: {
          create: dto.items.map((i) => ({
            productId: BigInt(i.productId),
            orderedQty: i.orderedQty,
            expectedRate: i.expectedRate,
          })),
        },
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: true } } } },
      },
    });
  }

  async updateOrderStatus(id: number, status: 'DRAFT' | 'SENT' | 'CANCELLED', storeId = 1) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: { supplier: { select: { storeId: true } } },
    });
    if (!po) throw new NotFoundException(`Purchase order not found with ID ${id}`);
    if (Number(po.supplier?.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: purchase order belongs to another store');
    }
    if (po.status === 'RECEIVED') {
      throw new BadRequestException('Completed purchase orders cannot be changed');
    }
    return this.prisma.purchaseOrder.update({
      where: { id },
      data: { status },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: true } } } },
      },
    });
  }

  listBills(storeId = 1) {
    return this.prisma.purchaseBill.findMany({
      where: { supplier: { storeId: BigInt(storeId) } },
      include: {
        supplier: { select: { id: true, name: true, gstin: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Posts a Purchase Bill / GRN: creates/updates batches (qty + freeQty), logs PURCHASE_IN
   * stock movements, updates linked PO received quantities, and posts to supplier ledger.
   */
  async createBill(dto: CreatePurchaseBillDto, userId?: number) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId, active: true } });
    if (!supplier) throw new NotFoundException(`Supplier not found with ID ${dto.supplierId}`);

    if (dto.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findUnique({ where: { id: dto.purchaseOrderId } });
      if (!po) throw new NotFoundException(`Purchase order not found with ID ${dto.purchaseOrderId}`);
      if (po.supplierId !== supplier.id) throw new BadRequestException('This purchase order belongs to another supplier');
      if (po.status === 'CANCELLED') throw new BadRequestException('This purchase order is cancelled');
    }
    const supplierBillNo = dto.supplierBillNo.trim();

    const discountAmount = Math.round((dto.discountAmount ?? 0) * 100) / 100;
    let subtotal = 0;
    let totalTax = 0;

    const preparedLines = dto.items.map((item) => {
      const lineSub = Math.round(item.qty * item.purchaseRate * 100) / 100;
      const gstRate = item.gstRate ?? 0;
      const taxAmount = Math.round(lineSub * (gstRate / 100) * 100) / 100;
      const lineTotal = Math.round((lineSub + taxAmount) * 100) / 100;
      subtotal += lineSub;
      totalTax += taxAmount;
      return { ...item, gstRate, taxAmount, lineTotal };
    });

    const totalAmount = Math.max(0, Math.round((subtotal + totalTax - discountAmount) * 100) / 100);
    const paidAmount = Math.min(totalAmount, Math.round((dto.paidAmount ?? 0) * 100) / 100);
    const paymentStatus = paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';
    // Goods from another state carry IGST; within the state the tax is half CGST and half SGST.
    const store = await this.settings.get(Number(supplier.storeId));
    const interState = supplier.stateCode.trim() !== store.stateCode.trim();
    const cgstAmount = interState ? 0 : r2(totalTax / 2);
    const sgstAmount = interState ? 0 : r2(totalTax - cgstAmount);
    const igstAmount = interState ? r2(totalTax) : 0;
    const billNumber = `BILL-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      // Raises what the shop owes first: it locks the supplier, so the duplicate check below cannot be passed twice.
      const owed = await tx.supplier.update({
        where: { id: supplier.id },
        data: { currentPayable: { increment: r2(totalAmount - paidAmount) } },
      });
      const nextPayable = r2(owed.currentPayable);
      const duplicate = await tx.purchaseBill.findFirst({
        where: { supplierId: supplier.id, supplierBillNo },
        select: { billNumber: true },
      });
      if (duplicate) {
        throw new ConflictException(`Supplier invoice ${supplierBillNo} is already entered as ${duplicate.billNumber}`);
      }

      const bill = await tx.purchaseBill.create({
        data: {
          billNumber,
          supplierBillNo,
          supplierId: supplier.id,
          purchaseOrderId: dto.purchaseOrderId ? BigInt(dto.purchaseOrderId) : null,
          billDate: dto.billDate ? new Date(dto.billDate) : new Date(),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          subtotal: Math.round(subtotal * 100) / 100,
          cgstAmount,
          sgstAmount,
          igstAmount,
          discountAmount,
          totalAmount,
          paidAmount,
          paymentStatus,
          createdBy: userId ? BigInt(userId) : null,
        },
      });

      for (const line of preparedLines) {
        const product = await tx.product.findFirst({ where: { id: line.productId, active: true } });
        if (!product) throw new NotFoundException(`Product not found with ID ${line.productId}`);

        const cf =
          line.unitMode === 'SECONDARY' && (product.conversionFactor ?? 1) > 1
            ? product.conversionFactor
            : 1;
        const baseQty = line.qty * cf;
        const baseFreeQty = (line.freeQty ?? 0) * cf;
        const totalUnits = baseQty + baseFreeQty;
        const basePurchaseRate =
          cf > 1 ? Math.round((line.purchaseRate / cf) * 10000) / 10000 : line.purchaseRate;
        const batchNumber = line.batchNumber.trim().toUpperCase();

        const existingBatch = await tx.productBatch.findFirst({
          where: { productId: product.id, batchNumber },
        });

        let batchId: bigint;
        let balanceAfter: number;

        if (existingBatch) {
          const updatedBatch = await tx.productBatch.update({
            where: { id: existingBatch.id },
            data: {
              initialQty: { increment: totalUnits },
              availableQty: { increment: totalUnits },
              purchaseRate: basePurchaseRate,
              mrp: line.mrp,
              sellingPrice: line.sellingPrice,
              status: 'ACTIVE',
            },
          });
          batchId = updatedBatch.id;
          balanceAfter = updatedBatch.availableQty;
        } else {
          const createdBatch = await tx.productBatch.create({
            data: {
              productId: product.id,
              batchNumber,
              mfgDate: line.mfgDate ? new Date(line.mfgDate) : null,
              expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
              purchaseRate: basePurchaseRate,
              mrp: line.mrp,
              sellingPrice: line.sellingPrice,
              initialQty: totalUnits,
              availableQty: totalUnits,
              status: 'ACTIVE',
            },
          });
          batchId = createdBatch.id;
          balanceAfter = createdBatch.availableQty;
        }

        await tx.purchaseBillItem.create({
          data: {
            purchaseBillId: bill.id,
            productId: product.id,
            batchId,
            batchNumber,
            mfgDate: line.mfgDate ? new Date(line.mfgDate) : null,
            expiryDate: line.expiryDate ? new Date(line.expiryDate) : null,
            qty: baseQty,
            freeQty: baseFreeQty,
            purchaseRate: basePurchaseRate,
            mrp: line.mrp,
            sellingPrice: line.sellingPrice,
            gstRate: line.gstRate,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            batchId,
            movementType: 'PURCHASE_IN',
            qtyDelta: totalUnits,
            balanceAfter,
            referenceType: 'PURCHASE_BILL',
            referenceId: bill.id,
            notes: `GRN ${billNumber} (${baseQty}${baseFreeQty > 0 ? `+${baseFreeQty} free` : ''}${cf > 1 ? ` [${line.qty}x${cf}]` : ''})`,
            performedBy: userId ? BigInt(userId) : null,
          },
        });

        if (dto.purchaseOrderId) {
          const poItem = await tx.purchaseOrderItem.findFirst({
            where: { purchaseOrderId: BigInt(dto.purchaseOrderId), productId: product.id },
          });
          if (poItem) {
            await tx.purchaseOrderItem.update({
              where: { id: poItem.id },
              data: { receivedQty: { increment: baseQty } },
            });
          }
        }
      }

      if (dto.purchaseOrderId) {
        const poItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: BigInt(dto.purchaseOrderId) },
        });
        const allReceived = poItems.length > 0 && poItems.every((i) => i.receivedQty >= i.orderedQty);
        await tx.purchaseOrder.update({
          where: { id: BigInt(dto.purchaseOrderId) },
          data: { status: allReceived ? 'RECEIVED' : 'PARTIAL' },
        });
      }

      await tx.partyLedger.create({
        data: {
          partyType: 'SUPPLIER',
          partyId: supplier.id,
          entryType: 'CREDIT',
          amount: totalAmount,
          balanceAfter: r2(nextPayable + paidAmount),
          paymentMode: 'BILL',
          referenceType: 'PURCHASE_BILL',
          referenceId: bill.id,
          notes: `Purchase Bill ${billNumber} (Inv: ${supplierBillNo})`,
          createdBy: userId ? BigInt(userId) : null,
        },
      });

      if (paidAmount > 0) {
        await tx.partyLedger.create({
          data: {
            partyType: 'SUPPLIER',
            partyId: supplier.id,
            entryType: 'DEBIT',
            amount: paidAmount,
            balanceAfter: nextPayable,
            paymentMode: 'CASH',
            referenceType: 'SUPPLIER_PAYMENT',
            referenceId: bill.id,
            notes: `Immediate payment on ${billNumber}`,
            createdBy: userId ? BigInt(userId) : null,
          },
        });
      }

      return tx.purchaseBill.findUniqueOrThrow({
        where: { id: bill.id },
        include: {
          supplier: { select: { id: true, name: true, gstin: true } },
          purchaseOrder: { select: { id: true, poNumber: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });
    });
  }
}

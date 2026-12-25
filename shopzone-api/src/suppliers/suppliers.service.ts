import { Injectable, NotFoundException } from '@nestjs/common';
import { r2 } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { SupplierDto, SupplierPaymentDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(storeId = 1) {
    return this.prisma.supplier.findMany({
      where: { active: true, storeId: BigInt(storeId) },
      orderBy: { name: 'asc' },
    });
  }

  create(dto: SupplierDto, storeId = 1) {
    return this.prisma.supplier.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        contactPerson: dto.contactPerson?.trim() || null,
        phone: dto.phone.trim(),
        email: dto.email?.trim() || null,
        gstin: dto.gstin?.trim().toUpperCase() || null,
        stateCode: dto.stateCode?.trim() || '36',
        address: dto.address?.trim() || null,
        paymentTermsDays: dto.paymentTermsDays ?? 30,
        active: true,
      },
    });
  }

  async update(id: number, dto: SupplierDto, storeId = 1) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, active: true, storeId: BigInt(storeId) },
    });
    if (!existing) throw new NotFoundException(`Supplier not found with ID ${id}`);

    return this.prisma.supplier.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        contactPerson: dto.contactPerson?.trim() || null,
        phone: dto.phone.trim(),
        email: dto.email?.trim() || null,
        gstin: dto.gstin?.trim().toUpperCase() || null,
        stateCode: dto.stateCode?.trim() || existing.stateCode,
        address: dto.address?.trim() || null,
        paymentTermsDays: dto.paymentTermsDays ?? existing.paymentTermsDays,
      },
    });
  }

  async remove(id: number, storeId = 1) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, active: true, storeId: BigInt(storeId) },
    });
    if (!existing) throw new NotFoundException(`Supplier not found with ID ${id}`);

    await this.prisma.supplier.update({ where: { id }, data: { active: false } });
    return { message: 'Supplier deactivated' };
  }

  async getLedger(id: number, storeId = 1) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, active: true, storeId: BigInt(storeId) },
    });
    if (!supplier) throw new NotFoundException(`Supplier not found with ID ${id}`);

    const entries = await this.prisma.partyLedger.findMany({
      where: { partyType: 'SUPPLIER', partyId: supplier.id },
      orderBy: { createdAt: 'desc' },
    });
    return { supplier, entries };
  }

  async recordPayment(supplierId: number, dto: SupplierPaymentDto, performedBy?: number, storeId = 1) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, active: true, storeId: BigInt(storeId) },
    });
    if (!supplier) throw new NotFoundException(`Supplier not found with ID ${supplierId}`);

    return this.prisma.$transaction(async (tx) => {
      // Atomic, and it locks the supplier until the end, so simultaneous payments and bills all count.
      const updatedSupplier = await tx.supplier.update({
        where: { id: supplier.id },
        data: { currentPayable: { decrement: dto.amount } },
      });
      const nextPayable = r2(updatedSupplier.currentPayable);

      if (dto.purchaseBillId) {
        const bill = await tx.purchaseBill.findFirst({
          where: { id: dto.purchaseBillId, supplierId: supplier.id },
        });
        // Naming a bill that is not this supplier's (or not this store's) is an error, not something to skip.
        if (!bill) throw new NotFoundException('Purchase bill not found for this supplier');
        const paid = await tx.purchaseBill.update({
          where: { id: bill.id },
          data: { paidAmount: { increment: dto.amount } },
        });
        await tx.purchaseBill.update({
          where: { id: bill.id },
          data: { paymentStatus: paid.paidAmount >= paid.totalAmount ? 'PAID' : 'PARTIAL' },
        });
      }

      const ledgerEntry = await tx.partyLedger.create({
        data: {
          storeId: supplier.storeId,
          partyType: 'SUPPLIER',
          partyId: supplier.id,
          entryType: 'DEBIT',
          amount: dto.amount,
          balanceAfter: nextPayable,
          paymentMode: dto.paymentMode.trim().toUpperCase(),
          referenceType: 'SUPPLIER_PAYMENT',
          referenceId: dto.purchaseBillId ? BigInt(dto.purchaseBillId) : null,
          notes: dto.notes?.trim() || `Payment to ${supplier.name}`,
          createdBy: performedBy ? BigInt(performedBy) : null,
        },
      });

      return { supplier: updatedSupplier, ledgerEntry };
    });
  }
}

import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminKhataAdjustDto, KhataRepaymentDto } from './dto/khata.dto';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class KhataService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async getMyKhata(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(userId) },
      select: { id: true, name: true, email: true, creditLimit: true, currentBalance: true },
    });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    const entries = await this.prisma.partyLedger.findMany({
      where: { partyType: 'CUSTOMER', partyId: user.id },
      orderBy: { createdAt: 'desc' },
    });

    return {
      creditLimit: r2(user.creditLimit),
      currentBalance: r2(user.currentBalance),
      availableCredit: r2(Math.max(0, user.creditLimit - user.currentBalance)),
      entries,
    };
  }

  async recordMyRepayment(userId: number, dto: KhataRepaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: BigInt(userId) } });
      if (!user) throw new NotFoundException(`User #${userId} not found`);

      const amount = r2(dto.amount);
      const nextBalance = r2(user.currentBalance - amount);

      await tx.user.update({
        where: { id: user.id },
        data: { currentBalance: nextBalance },
      });

      const ledgerEntry = await tx.partyLedger.create({
        data: {
          storeId: user.storeId,
          partyType: 'CUSTOMER',
          partyId: user.id,
          entryType: 'CREDIT',
          amount,
          balanceAfter: nextBalance,
          paymentMode: dto.paymentMode?.trim().toUpperCase() || 'UPI',
          referenceType: 'PAYMENT_RECEIPT',
          notes:
            dto.notes?.trim() ||
            (dto.referenceNo?.trim()
              ? `Khata repayment (Ref: ${dto.referenceNo.trim()})`
              : 'Customer Khata repayment'),
          createdBy: user.id,
        },
      });

      return {
        creditLimit: r2(user.creditLimit),
        currentBalance: nextBalance,
        availableCredit: r2(Math.max(0, user.creditLimit - nextBalance)),
        ledgerEntry,
      };
    });
  }

  async listAllCustomers(storeId = 1) {
    const users = await this.prisma.user.findMany({
      where: { active: true, storeId: BigInt(storeId), role: { in: ['CUSTOMER', 'B2B_BUYER'] } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        creditLimit: true,
        currentBalance: true,
      },
      orderBy: { name: 'asc' },
    });

    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      creditLimit: r2(u.creditLimit),
      currentBalance: r2(u.currentBalance),
      availableCredit: r2(Math.max(0, u.creditLimit - u.currentBalance)),
    }));
  }

  async getCustomerKhata(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(userId) },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        creditLimit: true,
        currentBalance: true,
      },
    });
    if (!user) throw new NotFoundException(`Customer #${userId} not found`);

    const entries = await this.prisma.partyLedger.findMany({
      where: { partyType: 'CUSTOMER', partyId: user.id },
      orderBy: { createdAt: 'desc' },
    });

    return {
      user: {
        ...user,
        creditLimit: r2(user.creditLimit),
        currentBalance: r2(user.currentBalance),
        availableCredit: r2(Math.max(0, user.creditLimit - user.currentBalance)),
      },
      entries,
    };
  }

  async adjustCustomerKhata(userId: number, adminId: number, dto: AdminKhataAdjustDto) {
    if (dto.entryType && (!dto.amount || dto.amount <= 0)) {
      throw new BadRequestException('Amount must be positive when recording a ledger adjustment');
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: BigInt(userId) } });
      if (!user) throw new NotFoundException(`Customer #${userId} not found`);

      const nextCreditLimit =
        dto.creditLimit !== undefined ? r2(dto.creditLimit) : r2(user.creditLimit);
      let nextBalance = r2(user.currentBalance);
      let ledgerEntry: any = null;

      if (dto.entryType && dto.amount && dto.amount > 0) {
        const amount = r2(dto.amount);
        nextBalance =
          dto.entryType === 'DEBIT'
            ? r2(user.currentBalance + amount)
            : r2(user.currentBalance - amount);

        ledgerEntry = await tx.partyLedger.create({
          data: {
            partyType: 'CUSTOMER',
            partyId: user.id,
            entryType: dto.entryType,
            amount,
            balanceAfter: nextBalance,
            paymentMode: dto.paymentMode?.trim().toUpperCase() || 'ADJUSTMENT',
            referenceType: 'ADMIN_ADJUSTMENT',
            notes: dto.notes?.trim() || `Admin ${dto.entryType} adjustment`,
            createdBy: BigInt(adminId),
          },
        });
      }

      const updated = await tx.user.update({
        where: { id: user.id },
        data: {
          creditLimit: nextCreditLimit,
          currentBalance: nextBalance,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          creditLimit: true,
          currentBalance: true,
        },
      });

      await this.audit?.log({
        actorId: adminId,
        action: 'KHATA_ADJUST',
        entityType: 'USER',
        entityId: user.id,
        before: {
          creditLimit: r2(user.creditLimit),
          currentBalance: r2(user.currentBalance),
        },
        after: {
          creditLimit: nextCreditLimit,
          currentBalance: nextBalance,
          entryType: dto.entryType ?? null,
          amount: dto.amount ?? null,
          notes: dto.notes ?? null,
        },
      });

      return {
        user: {
          ...updated,
          creditLimit: r2(updated.creditLimit),
          currentBalance: r2(updated.currentBalance),
          availableCredit: r2(Math.max(0, updated.creditLimit - updated.currentBalance)),
        },
        ledgerEntry,
      };
    });
  }
}

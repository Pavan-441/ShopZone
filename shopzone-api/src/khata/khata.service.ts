import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { postCustomerLedger } from '../common/customer-ledger';
import { Role } from '../common/enums/role.enum';
import { r2 } from '../common/money';
import { requireStoreId } from '../common/store-context';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { AdminKhataAdjustDto, KhataReceiptDto } from './dto/khata.dto';

const CUSTOMER_ROLES: string[] = [Role.CUSTOMER, Role.B2B_BUYER];

const KHATA_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  currentBalance: true,
} as const;

/** What customers owe the shop. There is no credit limit; a positive balance is owed, a negative one is an advance. */
@Injectable()
export class KhataService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async listAllCustomers(storeId = 1) {
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
      },
      select: KHATA_SELECT,
      orderBy: { name: 'asc' },
    });
    return users.map((u) => ({ ...u, currentBalance: r2(u.currentBalance) }));
  }

  async getCustomerKhata(userId: number, storeId = 1) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: BigInt(userId),
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
      },
      select: KHATA_SELECT,
    });
    if (!user) throw new NotFoundException(`Customer #${userId} not found`);

    const entries = await this.prisma.partyLedger.findMany({
      where: { partyType: 'CUSTOMER', partyId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return {
      user: { ...user, currentBalance: r2(user.currentBalance) },
      entries,
    };
  }

  /**
   * Records money received against a khata, capped at what is owed. Cash taken while the collector has an open POS shift
   * is tied to that shift, so the drawer count at closing includes it.
   */
  async recordReceipt(userId: number, staffId: number, dto: KhataReceiptDto) {
    return this.prisma.$transaction(async (tx) => {
      const owed = await this.lockBalance(tx, userId);
      const amount = r2(dto.amount);
      if (amount > owed) {
        throw new BadRequestException(
          owed > 0
            ? `Amount is more than the customer owes (${owed.toFixed(2)})`
            : 'This customer owes nothing',
        );
      }
      const shift = await tx.posShift.findFirst({
        where: { cashierId: BigInt(staffId), status: 'OPEN' },
        select: { id: true },
        orderBy: { openedAt: 'desc' },
      });
      const { balanceAfter, ledgerEntry } = await postCustomerLedger(tx, {
        customerId: BigInt(userId),
        entryType: 'CREDIT',
        amount,
        paymentMode: dto.paymentMode,
        referenceType: 'PAYMENT_RECEIPT',
        notes: dto.notes?.trim() || 'Khata payment received',
        createdBy: staffId,
        shiftId: shift?.id,
      });
      await this.audit?.log({
        actorId: staffId,
        action: 'KHATA_RECEIPT',
        entityType: 'USER',
        entityId: userId,
        before: { currentBalance: owed },
        after: {
          currentBalance: balanceAfter,
          amount,
          paymentMode: dto.paymentMode,
        },
      });
      return { user: await this.summary(tx, userId), ledgerEntry };
    });
  }

  async adjustCustomerKhata(
    userId: number,
    adminId: number,
    dto: AdminKhataAdjustDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockBalance(tx, userId);
      const { balanceAfter, ledgerEntry } = await postCustomerLedger(tx, {
        customerId: BigInt(userId),
        entryType: dto.entryType,
        amount: dto.amount,
        paymentMode: 'ADJUSTMENT',
        referenceType: 'ADMIN_ADJUSTMENT',
        notes: dto.notes.trim(),
        createdBy: adminId,
      });
      await this.audit?.log({
        actorId: adminId,
        action: 'KHATA_ADJUST',
        entityType: 'USER',
        entityId: userId,
        before: { currentBalance: before },
        after: {
          currentBalance: balanceAfter,
          entryType: dto.entryType,
          amount: dto.amount,
          notes: dto.notes.trim(),
        },
      });
      return { user: await this.summary(tx, userId), ledgerEntry };
    });
  }

  /** The customer's balance, with their row locked until the transaction ends. 404 for staff and other stores' people. */
  private async lockBalance(
    tx: StoreTransaction,
    userId: number,
  ): Promise<number> {
    const storeId = requireStoreId('khata balance');
    // Raw SQL is not rewritten by the scoped client, so the store filter is written out here.
    const rows = await tx.$queryRaw<Array<{ current_balance: unknown }>>`
      SELECT current_balance FROM user
      WHERE id = ${userId} AND store_id = ${storeId} AND role IN ('CUSTOMER', 'B2B_BUYER')
      FOR UPDATE`;
    const row = rows.at(0);
    if (!row) throw new NotFoundException(`Customer #${userId} not found`);
    return r2(Number(row.current_balance));
  }

  private async summary(tx: StoreTransaction, userId: number) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: BigInt(userId) },
      select: KHATA_SELECT,
    });
    return { ...user, currentBalance: r2(user.currentBalance) };
  }
}

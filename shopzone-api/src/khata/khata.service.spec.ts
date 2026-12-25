import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { runInStore } from '../common/store-context';
import { AdminKhataAdjustDto, KhataReceiptDto } from './dto/khata.dto';
import { KhataService } from './khata.service';

describe('KhataService', () => {
  /** A customer who owes `owed`; the balance moves the way the atomic database update would move it. */
  const makeService = (owed: number | null) => {
    let balance = owed ?? 0;
    const customer = () => ({
      id: 5n,
      name: 'Ravi',
      email: 'ravi@test.com',
      role: 'CUSTOMER',
      currentBalance: balance,
    });
    const prisma: any = {
      user: {
        findFirst: jest.fn(async () => (owed === null ? null : customer())),
        findUniqueOrThrow: jest.fn(async () => customer()),
        updateMany: jest.fn(async ({ data }: any) => {
          balance += data.currentBalance.increment;
          return { count: 1 };
        }),
      },
      partyLedger: {
        findMany: jest.fn().mockResolvedValue([{ id: 1n }]),
        create: jest.fn(async ({ data }: any) => data),
      },
      posShift: { findFirst: jest.fn().mockResolvedValue({ id: 4n }) },
      $queryRaw: jest.fn(async () =>
        owed === null ? [] : [{ current_balance: balance.toFixed(2) }],
      ),
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const audit: any = { log: jest.fn() };
    return { service: new KhataService(prisma, audit), prisma, audit };
  };

  it('shows what a customer owes with their ledger', async () => {
    const { service } = makeService(1200);
    const res = await service.getCustomerKhata(5);
    expect(res.user.currentBalance).toBe(1200);
    expect(res.user).not.toHaveProperty('creditLimit');
    expect(res.entries).toHaveLength(1);
  });

  it('throws NotFoundException when the customer does not exist', async () => {
    const { service } = makeService(null);
    await expect(service.getCustomerKhata(999)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      runInStore(1, () =>
        service.recordReceipt(999, 7, { amount: 1, paymentMode: 'CASH' }),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('records money received, ties it to the open shift and audits it', async () => {
    const { service, prisma, audit } = makeService(1200);
    const res = await runInStore(1, () =>
      service.recordReceipt(5, 7, { amount: 500, paymentMode: 'CASH' }),
    );
    expect(res.user.currentBalance).toBe(700);
    expect(prisma.partyLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        partyType: 'CUSTOMER',
        entryType: 'CREDIT',
        amount: 500,
        balanceAfter: 700,
        referenceType: 'PAYMENT_RECEIPT',
        shiftId: 4n,
      }),
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'KHATA_RECEIPT', actorId: 7 }),
    );
  });

  it('refuses a receipt for more than is owed and changes nothing', async () => {
    const { service, prisma } = makeService(100);
    await expect(
      runInStore(1, () =>
        service.recordReceipt(5, 7, { amount: 100.01, paymentMode: 'UPI' }),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.partyLedger.create).not.toHaveBeenCalled();
  });

  it('lets a manager correct a balance with no upper limit', async () => {
    const { service, audit } = makeService(300);
    const res = await runInStore(1, () =>
      service.adjustCustomerKhata(5, 1, {
        entryType: 'DEBIT',
        amount: 45000,
        notes: 'Opening balance',
      }),
    );
    expect(res.user.currentBalance).toBe(45300);
    expect(res.ledgerEntry.entryType).toBe('DEBIT');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'KHATA_ADJUST',
        before: { currentBalance: 300 },
      }),
    );
  });

  it('rejects non-positive amounts and an adjustment without a reason', () => {
    const failing = (dto: object) =>
      validateSync(dto).map((error) => error.property);
    expect(
      failing(
        plainToInstance(AdminKhataAdjustDto, {
          entryType: 'CREDIT',
          amount: 0,
          notes: '',
        }),
      ),
    ).toEqual(['amount', 'notes']);
    expect(
      failing(
        plainToInstance(KhataReceiptDto, { amount: -5, paymentMode: 'CASH' }),
      ),
    ).toEqual(['amount']);
  });
});

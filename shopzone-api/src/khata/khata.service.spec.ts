import { BadRequestException, NotFoundException } from '@nestjs/common';
import { KhataService } from './khata.service';

describe('KhataService', () => {
  const makeService = () => {
    const prisma: any = {
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      partyLedger: {
        findMany: jest.fn(),
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const service = new KhataService(prisma);
    return { service, prisma };
  };

  it('returns my khata summary and ledger entries', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      id: 5n,
      name: 'Ravi',
      email: 'ravi@test.com',
      creditLimit: 5000,
      currentBalance: 1200,
    });
    prisma.partyLedger.findMany.mockResolvedValue([{ id: 1n, entryType: 'DEBIT', amount: 1200 }]);

    const res = await service.getMyKhata(5);
    expect(res.creditLimit).toBe(5000);
    expect(res.currentBalance).toBe(1200);
    expect(res.availableCredit).toBe(3800);
    expect(res.entries).toHaveLength(1);
  });

  it('records customer repayment and reduces currentBalance', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      id: 5n,
      creditLimit: 5000,
      currentBalance: 1200,
    });
    prisma.partyLedger.create.mockImplementation(async ({ data }: any) => data);

    const res = await service.recordMyRepayment(5, {
      amount: 500,
      paymentMode: 'UPI',
      referenceNo: 'UPI-123',
    });

    expect(res.currentBalance).toBe(700);
    expect(res.availableCredit).toBe(4300);
    expect(prisma.partyLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          partyType: 'CUSTOMER',
          entryType: 'CREDIT',
          amount: 500,
          balanceAfter: 700,
          referenceType: 'PAYMENT_RECEIPT',
        }),
      }),
    );
  });

  it('allows admin to update creditLimit and record DEBIT/CREDIT adjustment', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      id: 5n,
      creditLimit: 2000,
      currentBalance: 300,
    });
    prisma.partyLedger.create.mockImplementation(async ({ data }: any) => data);
    prisma.user.update.mockImplementation(async ({ data }: any) => ({
      id: 5n,
      name: 'Ravi',
      email: 'ravi@test.com',
      role: 'CUSTOMER',
      ...data,
    }));

    const res = await service.adjustCustomerKhata(5, 1, {
      creditLimit: 10000,
      entryType: 'DEBIT',
      amount: 450,
      notes: 'Manual opening balance',
    });

    expect(res.user.creditLimit).toBe(10000);
    expect(res.user.currentBalance).toBe(750);
    expect(res.user.availableCredit).toBe(9250);
    expect(res.ledgerEntry.entryType).toBe('DEBIT');
  });

  it('throws NotFoundException when customer does not exist', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getCustomerKhata(999)).rejects.toThrow(NotFoundException);
  });

  it('rejects admin adjustment with entryType but non-positive amount', async () => {
    const { service } = makeService();

    await expect(
      service.adjustCustomerKhata(5, 1, { entryType: 'CREDIT', amount: 0 }),
    ).rejects.toThrow(BadRequestException);
  });
});

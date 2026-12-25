import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { runInStore } from '../common/store-context';
import { PrismaService } from '../prisma/prisma.service';
import { AddressesService } from './addresses.service';

describe('AddressesService', () => {
  const caller = { id: 1, email: 'a@test.com', name: 'Asha', role: Role.CUSTOMER };
  const other = { id: 2, email: 'b@test.com', name: 'Bob', role: Role.CUSTOMER };

  const dto = (makeDefault = false) => ({
    fullName: ' Asha Rao ',
    phone: '9876543210',
    street: '42 Test Lane',
    city: 'Hyderabad',
    state: 'Telangana',
    pinCode: '500081',
    makeDefault,
  });

  function makeService(overrides: Record<string, unknown> = {}) {
    const tx = {
      // The lock on the customer's row: they exist in this store.
      $queryRaw: jest.fn().mockResolvedValue([{ id: 1n }]),
      address: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 10, ...data })),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 6, ...data })),
        delete: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      address: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        ...overrides,
      },
      $transaction: jest.fn().mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    return { service: new AddressesService(prisma), tx, prisma };
  }

  it('auto-defaults the first saved address and trims fields', async () => {
    const { service, tx } = makeService();
    const res = await runInStore(1, () => service.create(1, dto(false), caller));
    expect(res.defaultAddress).toBe(true);
    expect(res.fullName).toBe('Asha Rao');
    // There is no old default, and an UPDATE that matches nothing would deadlock with other customers' first addresses.
    expect(tx.address.updateMany).not.toHaveBeenCalled();
  });

  it('takes the default away from the address that had it', async () => {
    const { service, tx } = makeService();
    tx.address.findMany.mockResolvedValue([
      { id: 5n, defaultAddress: true },
      { id: 6n, defaultAddress: false },
    ]);
    await runInStore(1, () => service.create(1, dto(true), caller));
    expect(tx.address.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [5n] } },
      data: { defaultAddress: false },
    });
  });

  it('enforces the 10-address limit', async () => {
    const { service, tx } = makeService();
    tx.address.findMany.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ id: BigInt(i), defaultAddress: i === 0 })));
    await expect(runInStore(1, () => service.create(1, dto(false), caller))).rejects.toThrow(BadRequestException);
  });

  it('refuses a customer this store does not have', async () => {
    const { service, tx } = makeService();
    tx.$queryRaw.mockResolvedValue([]);
    await expect(runInStore(1, () => service.create(1, dto(false), caller))).rejects.toThrow(NotFoundException);
    expect(tx.address.create).not.toHaveBeenCalled();
  });

  it('promotes the next address when the default is deleted', async () => {
    const { service, tx } = makeService({
      findUnique: jest.fn().mockResolvedValue({ id: 5, userId: 1, defaultAddress: true }),
    });
    tx.address.findFirst.mockResolvedValue({ id: 6, userId: 1, defaultAddress: false });

    await service.remove(5, caller);
    expect(tx.address.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    expect(tx.address.update).toHaveBeenCalledWith({
      where: { id: 6 },
      data: { defaultAddress: true },
    });
  });

  it('denies access to another customer addresses', async () => {
    const { service } = makeService();
    await expect(service.list(1, other)).rejects.toThrow(ForbiddenException);
  });
});

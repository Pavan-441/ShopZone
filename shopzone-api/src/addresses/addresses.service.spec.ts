import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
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
      address: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 10, ...data })),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 6, ...data })),
        delete: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      address: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(null),
        ...overrides,
      },
      $transaction: jest.fn().mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    return { service: new AddressesService(prisma), tx, prisma };
  }

  it('auto-defaults the first saved address and trims fields', async () => {
    const { service } = makeService();
    const res = await service.create(1, dto(false), caller);
    expect(res.defaultAddress).toBe(true);
    expect(res.fullName).toBe('Asha Rao');
  });

  it('enforces the 10-address limit', async () => {
    const { service } = makeService({ count: jest.fn().mockResolvedValue(10) });
    await expect(service.create(1, dto(false), caller)).rejects.toThrow(BadRequestException);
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

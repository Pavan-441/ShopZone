import { ForbiddenException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  const makeService = () => {
    const prisma: any = {
      storeSettings: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      product: { count: jest.fn().mockResolvedValue(0) },
      posBill: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    return { service: new TenantsService(prisma), prisma };
  };

  it('blocks non-root store admins from managing tenants', async () => {
    const { service } = makeService();
    await expect(service.listTenants(2, Role.ADMIN)).rejects.toThrow(ForbiddenException);
  });

  it('creates a new tenant store and its ADMIN login', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.storeSettings.create.mockResolvedValue({
      id: 2n,
      storeName: 'Ramesh Supermart',
      subscriptionPlan: 'GOLD',
      monthlyRent: 999,
      rentStatus: 'ACTIVE',
      featureFlagsJson: '{}',
    });
    prisma.user.create.mockResolvedValue({
      id: 40n,
      name: 'Ramesh',
      email: 'ramesh@mart.in',
      role: 'ADMIN',
      storeId: 2n,
    });

    const res = await service.createTenant(
      {
        storeName: 'Ramesh Supermart',
        ownerName: 'Ramesh',
        adminEmail: 'ramesh@mart.in',
        adminPassword: 'Password@123',
        subscriptionPlan: 'GOLD',
      },
      1,
      Role.ADMIN,
    );
    expect(res.store.id).toBe(2);
    expect(res.adminUser.storeId).toBe(2);
    expect(res.adminUser.role).toBe('ADMIN');
  });

  it('renews rent and sets rentStatus to ACTIVE', async () => {
    const { service, prisma } = makeService();
    prisma.storeSettings.findUnique.mockResolvedValue({
      id: 2n,
      planExpiresAt: null,
      featureFlagsJson: '{}',
    });
    prisma.storeSettings.update.mockImplementation(async ({ data }: any) => ({
      id: 2n,
      ...data,
      featureFlagsJson: '{}',
    }));

    const res = await service.renewTenant(2, 30, 1, Role.ADMIN);
    expect(res.rentStatus).toBe('ACTIVE');
    expect(res.planExpiresAt).toBeInstanceOf(Date);
  });
});

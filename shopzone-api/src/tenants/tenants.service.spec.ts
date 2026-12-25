import { ForbiddenException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import type { MailService } from '../mail/mail.service';
import { TenantsService } from './tenants.service';

const superAdmin = {
  role: Role.ADMIN,
  scope: 'platform' as const,
  homeStoreId: 1,
};

describe('TenantsService', () => {
  const makeService = () => {
    const prisma: any = {
      storeSettings: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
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
      contact: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const mail = {
      encryptPassword: jest.fn((plain: string) => `enc(${plain})`),
      sendForStore: jest.fn().mockResolvedValue('store-mailbox'),
    };
    return {
      service: new TenantsService(prisma, mail as unknown as MailService),
      prisma,
      mail,
    };
  };

  it('blocks non-root store admins from managing tenants', async () => {
    const { service } = makeService();
    await expect(
      service.listTenants({ role: Role.ADMIN, scope: 'store', homeStoreId: 2 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks the root store admin when signed in at a counter instead of the Super Admin portal', async () => {
    const { service } = makeService();
    await expect(
      service.listTenants({
        role: Role.ADMIN,
        scope: 'counter',
        homeStoreId: 1,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates a new tenant store whose owner signs in with a PIN, not an email', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.storeSettings.create.mockResolvedValue({
      id: 2n,
      slug: 'ramesh-supermart',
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
        ownerPasscode: '482915',
        locationEmail: 'POS.Ramesh@Mart.in',
        locationPassword: 'counter-pass',
        smtpHost: 'smtp.gmail.com',
        smtpPassword: 'app password',
        subscriptionPlan: 'GOLD',
      },
      superAdmin,
    );
    expect(res.store.id).toBe(2);
    expect(res.adminUser.storeId).toBe(2);
    expect(res.adminUser.role).toBe('ADMIN');

    const owner = prisma.user.create.mock.calls[0][0].data;
    expect(owner.email).toBeUndefined();
    expect(owner.password).toBeUndefined();
    expect(owner.passcodeHash).toMatch(/^\$2[aby]\$/);

    const store = prisma.storeSettings.create.mock.calls[0][0].data;
    expect(store.locationEmail).toBe('pos.ramesh@mart.in');
    expect(store.smtpPasswordEnc).toBe('enc(app password)');
    expect(res.store).not.toHaveProperty('smtpPasswordEnc');
    expect(res.store).not.toHaveProperty('locationPasswordHash');
  });

  it('refuses half a mailbox (server without app password)', async () => {
    const { service } = makeService();
    await expect(
      service.createTenant(
        {
          storeName: 'Half Mail',
          ownerName: 'Owner',
          ownerPasscode: '4829',
          locationEmail: 'pos@half.in',
          locationPassword: 'counter-pass',
          smtpHost: 'smtp.gmail.com',
        },
        superAdmin,
      ),
    ).rejects.toThrow('both needed');
  });

  it('drops a saved mailbox when the location email changes', async () => {
    const { service, prisma } = makeService();
    prisma.storeSettings.findUnique.mockResolvedValue({
      id: 2n,
      locationEmail: 'old@mart.in',
      subscriptionPlan: 'GOLD',
      featureFlagsJson: '{}',
    });
    prisma.storeSettings.update.mockImplementation(async ({ data }: any) => ({
      id: 2n,
      featureFlagsJson: '{}',
      ...data,
    }));
    await service.updateTenant(2, { locationEmail: 'new@mart.in' }, superAdmin);
    expect(prisma.storeSettings.update.mock.calls[0][0].data).toMatchObject({
      smtpPasswordEnc: null,
      smtpHost: null,
    });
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

    const res = await service.renewTenant(2, 30, superAdmin);
    expect(res.rentStatus).toBe('ACTIVE');
    expect(res.planExpiresAt).toBeInstanceOf(Date);
    // A request the store had waiting is closed, so accepting it later cannot add the days again.
    expect(prisma.contact.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { requestStoreId: 2n, requestStatus: 'PENDING' },
        data: expect.objectContaining({ requestStatus: 'ACCEPTED' }),
      }),
    );
  });

  describe('renewal request from a store owner', () => {
    const owner = { email: 'owner@banu.in', name: 'Banu' };
    const store = {
      id: 3n,
      storeName: 'Banu Stores',
      subscriptionPlan: 'GOLD',
      monthlyRent: 999,
      planExpiresAt: new Date('2027-01-01'),
      rentStatus: 'ACTIVE',
    };

    it('sends the request to the platform owner and does not extend the plan', async () => {
      const { service, prisma } = makeService();
      prisma.storeSettings.findUnique.mockResolvedValue(store);
      const res = await service.requestRenewal(3, owner, {
        days: 30,
        paymentRef: 'UTR123',
      });
      expect(res.requested).toBe(true);
      expect(prisma.storeSettings.update).not.toHaveBeenCalled();
      expect(prisma.contact.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            storeId: 1n,
            email: owner.email,
            requestStoreId: 3n,
            requestDays: 30,
            requestStatus: 'PENDING',
            paymentRef: 'UTR123',
          }),
        }),
      );
    });

    it('keeps one waiting request per store and adds a later payment reference to it', async () => {
      const { service, prisma } = makeService();
      prisma.storeSettings.findUnique.mockResolvedValue(store);
      prisma.contact.findFirst.mockResolvedValue({ id: 5n, requestDays: 30 });

      await service.requestRenewal(3, owner, {});
      expect(prisma.contact.updateMany).not.toHaveBeenCalled();

      await service.requestRenewal(3, owner, { paymentRef: 'UTR9' });
      expect(prisma.contact.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: 5n, requestStatus: 'PENDING' },
        data: { paymentRef: 'UTR9' },
      });
      expect(prisma.contact.create).not.toHaveBeenCalled();
    });
  });

  describe('deciding a renewal request', () => {
    const pending = (prisma: any) => {
      prisma.contact.updateMany.mockResolvedValue({ count: 1 });
      prisma.contact.findUnique.mockResolvedValue({
        requestStoreId: 3n,
        requestDays: 60,
        requestStatus: 'ACCEPTED',
      });
      prisma.storeSettings.findUnique.mockResolvedValue({
        id: 3n,
        planExpiresAt: new Date('2099-01-01T00:00:00Z'),
        featureFlagsJson: '{}',
      });
      prisma.storeSettings.update.mockImplementation(async ({ data }: any) => ({
        id: 3n,
        featureFlagsJson: '{}',
        ...data,
      }));
    };

    it('accepting adds the days the store asked for, once', async () => {
      const { service, prisma } = makeService();
      pending(prisma);
      const res = await service.acceptRenewal(9, superAdmin);
      expect(prisma.contact.updateMany.mock.calls[0][0].where).toEqual({
        id: 9n,
        requestStatus: 'PENDING',
      });
      expect(prisma.storeSettings.update).toHaveBeenCalledTimes(1);
      const added =
        (res.planExpiresAt as Date).getTime() -
        Date.parse('2099-01-01T00:00:00Z');
      expect(Math.round(added / 86_400_000)).toBe(60);
      expect(res.rentStatus).toBe('ACTIVE');
    });

    it('refuses a request that was already decided', async () => {
      const { service, prisma } = makeService();
      pending(prisma);
      prisma.contact.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.acceptRenewal(9, superAdmin)).rejects.toThrow(
        'already accepted',
      );
      expect(prisma.storeSettings.update).not.toHaveBeenCalled();
    });

    it('refuses an ordinary message', async () => {
      const { service, prisma } = makeService();
      prisma.contact.findUnique.mockResolvedValue({ requestStoreId: null });
      await expect(service.acceptRenewal(1, superAdmin)).rejects.toThrow(
        'not found',
      );
    });

    it('declining saves the reason and leaves the store as it is', async () => {
      const { service, prisma } = makeService();
      pending(prisma);
      await service.declineRenewal(9, ' No payment received ', superAdmin);
      expect(prisma.contact.updateMany.mock.calls[0][0].data).toMatchObject({
        requestStatus: 'DECLINED',
        decisionNote: 'No payment received',
      });
      expect(prisma.storeSettings.update).not.toHaveBeenCalled();
    });

    it('only the platform owner can decide', async () => {
      const { service, prisma } = makeService();
      const owner = {
        role: Role.ADMIN,
        scope: 'store' as const,
        homeStoreId: 3,
      };
      await expect(service.acceptRenewal(9, owner)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.declineRenewal(9, undefined, owner)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.contact.updateMany).not.toHaveBeenCalled();
    });
  });
});

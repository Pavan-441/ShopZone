import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { parseCustomRole } from '../settings/module-flags';
import { UsersService } from './users.service';

describe('UsersService (Staff Management)', () => {
  const adminCaller = { id: 1, email: 'admin@shop.in', name: 'Owner', role: Role.ADMIN };
  const managerCaller = { id: 2, email: 'mgr@shop.in', name: 'Manager', role: Role.MANAGER };

  function makeService(overrides: Record<string, jest.Mock> = {}) {
    const prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 10n,
            name: data.name,
            email: data.email,
            phone: data.phone,
            role: data.role,
            active: data.active,
          }),
        ),
        update: jest.fn().mockImplementation(({ where, data }) =>
          Promise.resolve({
            id: BigInt(where.id),
            name: 'Staff',
            email: 'staff@shop.in',
            phone: null,
            role: data.role ?? Role.CASHIER,
            active: data.active ?? true,
          }),
        ),
        ...overrides,
      },
    } as unknown as PrismaService;

    return { service: new UsersService(prisma), prisma };
  }

  it('creates a CASHIER staff account with hashed password', async () => {
    const { service, prisma } = makeService();
    const res = await service.createStaff(
      {
        name: 'Raju',
        email: 'RAJU@Shop.in ',
        password: 'password123',
        phone: '9876543210',
        role: 'CASHIER',
      },
      managerCaller,
    );

    expect(res.email).toBe('raju@shop.in');
    expect(res.role).toBe('CASHIER');
    expect(res.active).toBe(true);
    const createArg = (prisma.user.create as jest.Mock).mock.calls[0][0];
    expect(createArg.data.password).not.toBe('password123');
    expect(await bcrypt.compare('password123', createArg.data.password)).toBe(true);
  });

  it('forbids MANAGER from creating an ADMIN account', async () => {
    const { service } = makeService();
    await expect(
      service.createStaff(
        { name: 'Admin2', email: 'a2@shop.in', password: 'password123', role: 'ADMIN' },
        managerCaller,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows ADMIN to create an ADMIN account', async () => {
    const { service } = makeService();
    const res = await service.createStaff(
      { name: 'Co-Owner', email: 'co@shop.in', password: 'password123', role: 'ADMIN' },
      adminCaller,
    );
    expect(res.role).toBe('ADMIN');
  });

  it('throws ConflictException when email already exists', async () => {
    const { service } = makeService({
      findFirst: jest.fn().mockResolvedValue({ id: 5n, email: 'dup@shop.in' }),
    });
    await expect(
      service.createStaff(
        { name: 'Dup', email: 'dup@shop.in', password: 'password123', role: 'CASHIER' },
        adminCaller,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('updates staff active status and role', async () => {
    const { service } = makeService({
      findUnique: jest.fn().mockResolvedValue({ id: 10n, role: Role.CASHIER, active: true }),
    });
    const res = await service.updateStaffStatus(10, { active: false, role: 'WAREHOUSE' }, managerCaller);
    expect(res.active).toBe(false);
    expect(res.role).toBe('WAREHOUSE');
  });

  it('forbids MANAGER from modifying an ADMIN account or assigning ADMIN role', async () => {
    const { service } = makeService({
      findUnique: jest.fn().mockResolvedValue({ id: 1n, role: Role.ADMIN, active: true }),
    });
    await expect(
      service.updateStaffStatus(1, { active: false }, managerCaller),
    ).rejects.toThrow(ForbiddenException);

    const { service: s2 } = makeService({
      findUnique: jest.fn().mockResolvedValue({ id: 10n, role: Role.CASHIER, active: true }),
    });
    await expect(
      s2.updateStaffStatus(10, { role: 'ADMIN' }, managerCaller),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when staff id does not exist', async () => {
    const { service } = makeService();
    await expect(
      service.updateStaffStatus(999, { active: false }, adminCaller),
    ).rejects.toThrow(NotFoundException);
  });

  describe('custom roles', () => {
    const saved = {
      id: 7n,
      storeId: 1n,
      name: 'Clerk',
      description: null,
      permissionsJson: JSON.stringify({ products: true, operations: ['product.create'] }),
      active: true,
      createdAt: new Date(),
      _count: { users: 0 },
    };
    const limited = { ...managerCaller, customRolePermissions: parseCustomRole(saved) };

    function makeRoles(role: Partial<typeof saved> = {}, users = 0) {
      const row = { ...saved, ...role };
      const { service, prisma } = makeService({
        count: jest.fn().mockResolvedValue(users),
        findUnique: jest.fn().mockResolvedValue({ id: 2n, storeId: 1n, role: Role.MANAGER }),
      });
      const customRole = {
        findFirst: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...row, ...data })),
        delete: jest.fn().mockResolvedValue(row),
      };
      Object.assign(prisma, { customRole });
      return { service, customRole };
    }

    it('keeps the saved operations when a page from before they existed saves the role', async () => {
      const { service } = makeRoles();
      const role = await service.updateRole(7, { name: 'Clerk', permissions: { products: true } });
      expect(role.permissions.operations).toEqual(['product.create']);
    });

    it('refuses an operation it does not know', async () => {
      const { service } = makeRoles();
      const permissions = { products: true, operations: ['product.fly'] } as never;
      await expect(service.updateRole(7, { name: 'Clerk', permissions })).rejects.toThrow('unknown permission');
    });

    it('does not delete a role someone still has', async () => {
      const used = makeRoles({}, 2);
      await expect(used.service.deleteRole(7)).rejects.toThrow('2 staff accounts');
      expect(used.customRole.delete).not.toHaveBeenCalled();
      const free = makeRoles();
      await free.service.deleteRole(7);
      expect(free.customRole.delete).toHaveBeenCalled();
    });

    it('does not give anyone a switched-off role', async () => {
      const { service } = makeRoles({ active: false });
      await expect(service.updateStaffStatus(2, { customRoleId: 7 }, adminCaller)).rejects.toThrow('switched off');
    });

    it('nobody but the owner changes who has which role', async () => {
      const { service } = makeRoles();
      await expect(service.updateStaffStatus(2, { customRoleId: null }, managerCaller)).rejects.toThrow(ForbiddenException);
    });

    it('someone with a custom role cannot get around it through another staff account', async () => {
      const { service } = makeRoles();
      const account = { name: 'Second me', passcode: '4821', role: 'MANAGER' as const };
      await expect(service.createStaff(account, limited)).rejects.toThrow(ForbiddenException);
      await expect(service.updateStaffStatus(3, { passcode: '4821' }, limited)).rejects.toThrow(ForbiddenException);
    });
  });
});

import type { TokenScope } from '../common/store-scope';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { readCustomRole } from '../settings/module-flags';
import { ModuleAccessGuard } from './module-access.guard';

describe('ModuleAccessGuard', () => {
  const createContext = (user?: { id: number; role: Role; storeId: number; scope?: TokenScope }): ExecutionContext =>
    ({
      getHandler: () => () => {},
      getClass: () => class {},
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  it('rejects non-root ADMIN on SuperAdminOnly routes', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockImplementation((key) => key === 'superAdminOnly'),
    } as unknown as Reflector;
    const prisma = { storeSettings: { findUnique: jest.fn() } } as unknown as PrismaService;
    const guard = new ModuleAccessGuard(reflector, prisma as unknown as PlatformPrismaService);

    await expect(
      guard.canActivate(createContext({ id: 2, role: Role.ADMIN, storeId: 2 })),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      guard.canActivate(createContext({ id: 1, role: Role.ADMIN, storeId: 1, scope: 'platform' })),
    ).resolves.toBe(true);

    // The same account unlocked at a store counter carries no platform rights.
    await expect(
      guard.canActivate(createContext({ id: 1, role: Role.ADMIN, storeId: 1, scope: 'counter' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('denies Store Admin if Super Admin disabled the module on store plan', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockImplementation((key) => (key === 'requireModule' ? 'analytics' : false)),
    } as unknown as Reflector;
    const prisma = {
      storeSettings: {
        findUnique: jest.fn().mockResolvedValue({
          featureFlagsJson: JSON.stringify({ analytics: false }),
          rolePermissionsJson: null,
        }),
      },
    } as unknown as PrismaService;
    const guard = new ModuleAccessGuard(reflector, prisma as unknown as PlatformPrismaService);

    await expect(
      guard.canActivate(createContext({ id: 2, role: Role.ADMIN, storeId: 2 })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces strict boolean === true for staff rolePermissions', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockImplementation((key) => (key === 'requireModule' ? 'returns' : false)),
    } as unknown as Reflector;
    const prisma = {
      storeSettings: {
        findUnique: jest.fn().mockResolvedValue({
          featureFlagsJson: JSON.stringify({ returns: true }),
          rolePermissionsJson: JSON.stringify({
            CASHIER: { returns: 'true' }, // non-boolean must be denied
            MANAGER: { returns: true },
          }),
        }),
      },
    } as unknown as PrismaService;
    const guard = new ModuleAccessGuard(reflector, prisma as unknown as PlatformPrismaService);

    await expect(
      guard.canActivate(createContext({ id: 10, role: Role.CASHIER, storeId: 1 })),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      guard.canActivate(createContext({ id: 11, role: Role.MANAGER, storeId: 1 })),
    ).resolves.toBe(true);
  });

  it('asks a custom role for the operation of the route, and nobody else', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockImplementation((key) => (key === 'requireModule' ? 'products' : false)),
      get: jest.fn().mockReturnValue(['product.delete']),
    } as unknown as Reflector;
    const prisma = { storeSettings: { findUnique: jest.fn().mockResolvedValue(null) } };
    const guard = new ModuleAccessGuard(reflector, prisma as unknown as PlatformPrismaService);
    const manager = { id: 5, role: Role.MANAGER, storeId: 2 };
    const withRole = (operations: string[]) => ({
      ...manager,
      customRolePermissions: readCustomRole({ products: true, operations }),
    });

    await expect(guard.canActivate(createContext(withRole(['product.create'])))).rejects.toThrow('product.delete');
    await expect(guard.canActivate(createContext(withRole(['product.delete'])))).resolves.toBe(true);
    await expect(guard.canActivate(createContext(manager))).resolves.toBe(true);
    await expect(guard.canActivate(createContext({ ...manager, role: Role.ADMIN }))).resolves.toBe(true);
  });
});

import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { ModuleAccessGuard } from './module-access.guard';

describe('ModuleAccessGuard (Kuber RBAC)', () => {
  const createContext = (user?: { id: number; role: Role; storeId: number }): ExecutionContext =>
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
    const guard = new ModuleAccessGuard(reflector, prisma);

    await expect(
      guard.canActivate(createContext({ id: 2, role: Role.ADMIN, storeId: 2 })),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      guard.canActivate(createContext({ id: 1, role: Role.ADMIN, storeId: 1 })),
    ).resolves.toBe(true);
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
    const guard = new ModuleAccessGuard(reflector, prisma);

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
    const guard = new ModuleAccessGuard(reflector, prisma);

    await expect(
      guard.canActivate(createContext({ id: 10, role: Role.CASHIER, storeId: 1 })),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      guard.canActivate(createContext({ id: 11, role: Role.MANAGER, storeId: 1 })),
    ).resolves.toBe(true);
  });
});

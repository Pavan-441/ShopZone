import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  ModuleKey,
  REQUIRE_MODULE_KEY,
  SUPER_ADMIN_ONLY_KEY,
} from '../common/decorators/require-module.decorator';
import { Role } from '../common/enums/role.enum';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { isPlatformAdmin } from '../common/store-scope';
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_ROLE_PERMISSIONS,
  FeatureFlags,
  RolePermissions,
  StaffModuleFlags,
  StaffRoleKey,
} from '../settings/settings.service';

@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    // Guards run before a request's store is set, and this reads the caller's own store's settings by explicit id.
    private readonly prisma: PlatformPrismaService,
  ) {}

  private parseFlags(raw?: string | null): FeatureFlags {
    if (!raw) return { ...DEFAULT_FEATURE_FLAGS };
    try {
      return { ...DEFAULT_FEATURE_FLAGS, ...(JSON.parse(raw) as Partial<FeatureFlags>) };
    } catch {
      return { ...DEFAULT_FEATURE_FLAGS };
    }
  }

  private parseRolePermissions(raw?: string | null): RolePermissions {
    const base: RolePermissions = {
      MANAGER: { ...DEFAULT_ROLE_PERMISSIONS.MANAGER },
      CASHIER: { ...DEFAULT_ROLE_PERMISSIONS.CASHIER },
      WAREHOUSE: { ...DEFAULT_ROLE_PERMISSIONS.WAREHOUSE },
    };
    if (!raw) return base;
    try {
      const parsed = JSON.parse(raw) as Partial<Record<StaffRoleKey, Partial<StaffModuleFlags>>>;
      return {
        MANAGER: { ...base.MANAGER, ...(parsed.MANAGER ?? {}) },
        CASHIER: { ...base.CASHIER, ...(parsed.CASHIER ?? {}) },
        WAREHOUSE: { ...base.WAREHOUSE, ...(parsed.WAREHOUSE ?? {}) },
      };
    } catch {
      return base;
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const superAdminOnly = this.reflector.getAllAndOverride<boolean>(SUPER_ADMIN_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();

    if (superAdminOnly) {
      if (!user || !isPlatformAdmin(user)) {
        throw new ForbiddenException('Only Platform Super Admin can access this resource');
      }
      return true;
    }

    const requiredModule = this.reflector.getAllAndOverride<ModuleKey>(REQUIRE_MODULE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredModule) {
      return true;
    }

    if (!user) {
      throw new ForbiddenException('Access denied: authentication required');
    }

    const storeId = user.storeId ?? 1;
    const settings = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: { featureFlagsJson: true, rolePermissionsJson: true },
    });

    const flags = this.parseFlags(settings?.featureFlagsJson);
    if (requiredModule !== 'products' && requiredModule !== 'inventory') {
      if (flags[requiredModule] !== true) {
        throw new ForbiddenException(
          `Module "${requiredModule}" is disabled for your store subscription plan`,
        );
      }
    }

    if (user.role === Role.ADMIN) {
      return true;
    }

    if (
      user.role === Role.MANAGER ||
      user.role === Role.CASHIER ||
      user.role === Role.WAREHOUSE
    ) {
      if (user.customRolePermissions) {
        if (user.customRolePermissions[requiredModule] === true) {
          return true;
        }
        throw new ForbiddenException(
          `You do not have permission to access module: ${requiredModule}`,
        );
      }
      const rolePerms = this.parseRolePermissions(settings?.rolePermissionsJson);
      if (rolePerms[user.role as StaffRoleKey]?.[requiredModule] === true) {
        return true;
      }
      throw new ForbiddenException(
        `You do not have permission to access module: ${requiredModule}`,
      );
    }

    throw new ForbiddenException('Access denied: insufficient module permissions');
  }
}

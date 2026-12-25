import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  ModuleKey,
  REQUIRE_MODULE_KEY,
  REQUIRE_OPERATION_KEY,
  SUPER_ADMIN_ONLY_KEY,
} from '../common/decorators/require-module.decorator';
import { Role } from '../common/enums/role.enum';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { hasOperation } from '../common/role-access';
import { isPlatformAdmin } from '../common/store-scope';
import { parseFlags, parseRolePermissions } from '../settings/module-flags';
import type { RoleOperation } from '../settings/role-operations';

@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    // Guards run before a request's store is set, and this reads the caller's own store's settings by explicit id.
    private readonly prisma: PlatformPrismaService,
  ) {}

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

    const flags = parseFlags(settings?.featureFlagsJson);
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
        if (user.customRolePermissions[requiredModule] !== true) {
          throw new ForbiddenException(
            `You do not have permission to access module: ${requiredModule}`,
          );
        }
        const operations = this.reflector.get<RoleOperation[] | undefined>(
          REQUIRE_OPERATION_KEY,
          context.getHandler(),
        );
        if (operations && !operations.some((o) => hasOperation(user, o))) {
          throw new ForbiddenException(
            `Your role does not allow this action (${operations[0]})`,
          );
        }
        return true;
      }
      const rolePerms = parseRolePermissions(settings?.rolePermissionsJson);
      if (rolePerms[user.role][requiredModule] === true) {
        return true;
      }
      throw new ForbiddenException(
        `You do not have permission to access module: ${requiredModule}`,
      );
    }

    throw new ForbiddenException('Access denied: insufficient module permissions');
  }
}

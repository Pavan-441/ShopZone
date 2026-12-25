import { SetMetadata } from '@nestjs/common';
import type { RoleOperation } from '../../settings/role-operations';
import type { StaffModuleFlags } from '../../settings/settings.service';

export const REQUIRE_MODULE_KEY = 'requireModule';
export const REQUIRE_OPERATION_KEY = 'requireOperation';
export const SUPER_ADMIN_ONLY_KEY = 'superAdminOnly';

export type ModuleKey = keyof StaffModuleFlags;

/**
 * Enforces both Super-Admin store plan licensing (`featureFlags`) and
 * Store-Admin per-location staff role permissions (`rolePermissions`).
 */
export const RequireModule = (moduleKey: ModuleKey) =>
  SetMetadata(REQUIRE_MODULE_KEY, moduleKey);

/**
 * The action a custom role must allow for this route, on top of `@RequireModule`. With several, any one of them opens
 * the route and the handler decides which one the request needs. People without a custom role are not affected.
 */
export const RequireOperation = (...operations: RoleOperation[]) =>
  SetMetadata(REQUIRE_OPERATION_KEY, operations);

/**
 * Restricts a controller or handler strictly to Platform Super Admin
 * (`role === 'ADMIN' && storeId === 1`).
 */
export const SuperAdminOnly = () => SetMetadata(SUPER_ADMIN_ONLY_KEY, true);

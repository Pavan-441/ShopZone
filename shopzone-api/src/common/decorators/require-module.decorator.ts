import { SetMetadata } from '@nestjs/common';
import type { StaffModuleFlags } from '../../settings/settings.service';

export const REQUIRE_MODULE_KEY = 'requireModule';
export const SUPER_ADMIN_ONLY_KEY = 'superAdminOnly';

export type ModuleKey = keyof StaffModuleFlags;

/**
 * Enforces both Super-Admin store plan licensing (`featureFlags`) and
 * Store-Admin per-location staff role permissions (`rolePermissions`).
 */
export const RequireModule = (moduleKey: ModuleKey) =>
  SetMetadata(REQUIRE_MODULE_KEY, moduleKey);

/**
 * Restricts a controller or handler strictly to Platform Super Admin
 * (`role === 'ADMIN' && storeId === 1`).
 */
export const SuperAdminOnly = () => SetMetadata(SUPER_ADMIN_ONLY_KEY, true);

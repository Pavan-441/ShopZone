import type { TokenScope } from '../store-scope';
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { StaffModuleFlags } from '../../settings/settings.service';
import { Role } from '../enums/role.enum';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  /** What the sign-in token may be used for; only `platform` carries Super Admin rights. */
  scope?: TokenScope;
  /** The store this request works in. */
  storeId?: number;
  /** The store the account itself belongs to. Differs from `storeId` only when the platform owner is helping another store. */
  homeStoreId?: number;
  customRoleId?: number | null;
  customRoleName?: string | null;
  customRolePermissions?: Partial<StaffModuleFlags> | null;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    return request.user;
  },
);

/**
 * The role of whoever is asking, also on public routes where login is optional: `StoreContextInterceptor` reads it from a
 * valid token. `undefined` for a visitor. It only decides what to show (see `products/product-view.ts`), never access.
 */
export const ViewerRole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Role | undefined => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ user?: AuthUser; viewerRole?: Role }>();
    return request.user?.role ?? request.viewerRole;
  },
);

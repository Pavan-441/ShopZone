import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { StaffModuleFlags } from '../../settings/settings.service';
import { Role } from '../enums/role.enum';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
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

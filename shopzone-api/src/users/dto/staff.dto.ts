import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { CustomRolePermissions } from '../../settings/module-flags';

export const STAFF_ROLES = ['CASHIER', 'WAREHOUSE', 'MANAGER', 'ADMIN'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export class CreateStaffDto {
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  @MinLength(2, { message: 'Name must be at least 2 characters' })
  @MaxLength(50, { message: 'Name must be at most 50 characters' })
  name!: string;

  @IsOptional()
  @IsEmail({}, { message: 'Email must be a valid email address' })
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'Passcode must be 4 to 8 digits' })
  passcode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsIn(STAFF_ROLES, { message: 'Role must be CASHIER, WAREHOUSE, MANAGER, or ADMIN' })
  role!: StaffRole;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customRoleId?: number | null;
}

export class UpdateStaffStatusDto {
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsIn(STAFF_ROLES, { message: 'Role must be CASHIER, WAREHOUSE, MANAGER, or ADMIN' })
  role?: StaffRole;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customRoleId?: number | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'Passcode must be 4 to 8 digits' })
  passcode?: string;
}

export class CustomRoleDto {
  @IsString()
  @IsNotEmpty({ message: 'Role name is required' })
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  /** The modules the role opens, and `operations`: the ids from settings/role-operations.ts it allows there. */
  @IsObject()
  permissions!: Partial<CustomRolePermissions>;
}

export class RoleActiveDto {
  @IsBoolean()
  active!: boolean;
}

import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { FeatureFlags } from '../../settings/settings.service';

export class CreateTenantDto {
  @IsString()
  @MaxLength(150)
  storeName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  legalName?: string;

  @IsString()
  @MaxLength(120)
  ownerName!: string;

  /** The owner signs in at the counter with this PIN; there is no owner email or password any more. */
  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'Owner PIN must be 4 to 8 digits' })
  ownerPasscode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  subscriptionPlan?: string; // SILVER | GOLD | PREMIUM

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyRent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  validDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  locationName?: string;

  /** Activates the store's counters, receives reset codes and is the address store emails come from. */
  @IsEmail()
  @MaxLength(120)
  locationEmail!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  locationPassword!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  locationAddress?: string;

  /** The location email's mail server, e.g. smtp.gmail.com, so store emails are sent from that address. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  smtpHost?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  smtpPort?: number;

  /** The mailbox's app password; stored encrypted and never returned. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  smtpPassword?: string;
}

export class UpdateTenantDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  storeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  subscriptionPlan?: string;

  @IsOptional()
  @IsObject()
  featureFlags?: Partial<FeatureFlags>;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyRent?: number;

  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED', 'EXPIRED'])
  rentStatus?: string;

  @IsOptional()
  @IsDateString()
  planExpiresAt?: string;

  /** Sets a new PIN for the store's owner (for a lost PIN). */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,8}$/, { message: 'Owner PIN must be 4 to 8 digits' })
  ownerPasscode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  locationName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  locationEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  locationPassword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  locationAddress?: string;

  /** The location email's mail server, e.g. smtp.gmail.com, so store emails are sent from that address. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  smtpHost?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  smtpPort?: number;

  /** The mailbox's app password; stored encrypted and never returned. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  smtpPassword?: string;

  /** Removes the saved mailbox, so the store's emails go through the platform account again. */
  @IsOptional()
  @IsBoolean()
  clearMailbox?: boolean;
}

export class RenewTenantDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  days?: number;
}

export class UpdatePlanPricesDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  SILVER!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  GOLD!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  PREMIUM!: number;
}

export class SelfServeRenewDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(366)
  days?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  paymentRef?: string;
}

export class DeclineRenewalDto {
  /** Shown to the store owner. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class TestEmailDto {
  /** Where to send the test; defaults to the store's location email. */
  @IsOptional()
  @IsEmail()
  to?: string;
}

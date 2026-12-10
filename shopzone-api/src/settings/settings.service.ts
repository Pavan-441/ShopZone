import { ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { IsObject, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { UPI_ID_PATTERN } from '../common/upi-id';
import type { StoreSettings as StoreSettingsRow } from '@prisma/client';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PrismaService } from '../prisma/prisma.service';

export interface FeatureFlags {
  pos: boolean;
  onlineStore: boolean;
  b2bMode: boolean;
  khata: boolean;
  purchases: boolean;
  returns: boolean;
  promos: boolean;
  analytics: boolean;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  pos: true,
  onlineStore: true,
  b2bMode: true,
  khata: true,
  purchases: true,
  returns: true,
  promos: true,
  analytics: true,
};

export type StaffRoleKey = 'MANAGER' | 'CASHIER' | 'WAREHOUSE';

export interface StaffModuleFlags extends FeatureFlags {
  products: boolean;
  inventory: boolean;
}

export type RolePermissions = Record<StaffRoleKey, StaffModuleFlags>;

export const DEFAULT_ROLE_PERMISSIONS: RolePermissions = {
  MANAGER: {
    pos: true,
    onlineStore: true,
    b2bMode: true,
    khata: true,
    purchases: true,
    returns: true,
    promos: true,
    analytics: true,
    products: true,
    inventory: true,
  },
  CASHIER: {
    pos: true,
    onlineStore: false,
    b2bMode: true,
    khata: true,
    purchases: false,
    returns: false,
    promos: false,
    analytics: false,
    products: false,
    inventory: false,
  },
  WAREHOUSE: {
    pos: false,
    onlineStore: false,
    b2bMode: false,
    khata: false,
    purchases: true,
    returns: true,
    promos: false,
    analytics: false,
    products: true,
    inventory: true,
  },
};

/**
 * What anyone on the internet may read about a store (its storefront and receipts need these and nothing else).
 * An explicit allow-list: a column added to `store_settings` later stays private until it is listed here.
 */
export interface PublicStoreSettings {
  id: bigint;
  storeName: string;
  legalName: string;
  gstin: string | null;
  stateCode: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  tagline: string | null;
  footerNote: string | null;
  upiId: string | null;
}

export interface StaffStoreSettings extends PublicStoreSettings {
  invoicePrefix: string;
  posPrefix: string;
  featureFlags: FeatureFlags;
  rolePermissions: RolePermissions;
}

/** The subscription and billing side of the row: only the store's ADMIN sees it. */
export interface AdminStoreSettings extends StaffStoreSettings {
  nextInvoiceSeq: number;
  expiryRescueRulesJson: string | null;
  subscriptionPlan: string;
  ownerName: string | null;
  monthlyRent: number;
  planExpiresAt: Date | null;
  rentStatus: string;
}

export function toPublicSettings(row: StoreSettingsRow): PublicStoreSettings {
  return {
    id: row.id,
    storeName: row.storeName,
    legalName: row.legalName,
    gstin: row.gstin,
    stateCode: row.stateCode,
    address: row.address,
    phone: row.phone,
    email: row.email,
    tagline: row.tagline,
    footerNote: row.footerNote,
    upiId: row.upiId,
  };
}

export const PLAN_PRESETS: Record<'SILVER' | 'GOLD' | 'PREMIUM', FeatureFlags> = {
  SILVER: {
    pos: true,
    onlineStore: false,
    b2bMode: false,
    khata: true,
    purchases: false,
    returns: false,
    promos: false,
    analytics: false,
  },
  GOLD: {
    pos: true,
    onlineStore: true,
    b2bMode: false,
    khata: true,
    purchases: true,
    returns: true,
    promos: true,
    analytics: false,
  },
  PREMIUM: { ...DEFAULT_FEATURE_FLAGS },
};

export class UpdateStoreSettingsDto {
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
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  invoicePrefix?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  posPrefix?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  footerNote?: string;

  /** The shop's own UPI id (e.g. `shop@okbank`) that customers pay to; send an empty string to clear it. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @ValidateIf((_dto: UpdateStoreSettingsDto, value: unknown) => value !== '')
  @Matches(UPI_ID_PATTERN, { message: 'upiId must look like name@bank' })
  upiId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  subscriptionPlan?: string;

  @IsOptional()
  @IsObject()
  featureFlags?: Partial<FeatureFlags>;

  @IsOptional()
  @IsString()
  featureFlagsJson?: string;

  @IsOptional()
  @IsObject()
  rolePermissions?: Partial<Record<StaffRoleKey, Partial<StaffModuleFlags>>>;

  @IsOptional()
  @IsString()
  rolePermissionsJson?: string;

  @IsOptional()
  @IsString()
  expiryRescueRulesJson?: string;
}

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Seeding the very first store happens at start-up, with no store yet; creating stores is a platform job.
    private readonly platform: PlatformPrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const count = await this.platform.storeSettings.count();
      if (count === 0) {
        await this.platform.storeSettings.create({
          data: {
            storeName: 'ShopZone',
            legalName: 'ShopZone Retail Pvt Ltd',
            gstin: '36AABCS1429B1ZS',
            stateCode: '36',
            address: '123 Commerce Street, Hyderabad, Telangana - 500081',
            phone: '+91 98765 43210',
            email: 'info@shopzone.com',
            invoicePrefix: 'ORD',
            posPrefix: 'POS',
            nextInvoiceSeq: 1,
            tagline: 'Fresh Groceries & Wholesale Mart',
            footerNote: 'Thank you for shopping with us! Goods once sold will be exchanged as per store policy.',
            subscriptionPlan: 'PREMIUM',
            featureFlagsJson: JSON.stringify(DEFAULT_FEATURE_FLAGS),
            expiryRescueRulesJson: JSON.stringify([
              { daysLeft: 30, discountPct: 10 },
              { daysLeft: 15, discountPct: 25 },
              { daysLeft: 7, discountPct: 40 },
            ]),
          },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Skipping store_settings seed: ${msg}`);
    }
  }

  private parseFlags(raw?: string | null): FeatureFlags {
    if (!raw) return { ...DEFAULT_FEATURE_FLAGS };
    try {
      const parsed = JSON.parse(raw) as Partial<FeatureFlags>;
      return { ...DEFAULT_FEATURE_FLAGS, ...parsed };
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

  private async findRow(storeId: number): Promise<StoreSettingsRow> {
    let row = await this.prisma.storeSettings.findUnique({ where: { id: BigInt(storeId) } });
    if (!row && storeId === 1) {
      row = await this.prisma.storeSettings.findFirst();
    }
    if (!row) {
      // Never create a store's settings on the fly: a request for a store that does not exist is an error, and a
      // missing row for the first store is only ever repaired by the start-up seed.
      throw new NotFoundException(`Store ${storeId} not found`);
    }
    return row;
  }

  /** The whole row, for the server's own use (tax, invoice numbers). Never return this from a route. */
  async get(storeId = 1) {
    const row = await this.findRow(storeId);
    return {
      ...row,
      featureFlags: this.parseFlags(row.featureFlagsJson),
      rolePermissions: this.parseRolePermissions(row.rolePermissionsJson),
    };
  }

  /** `GET /settings`: contact details and the UPI id only. */
  async getPublic(storeId = 1): Promise<PublicStoreSettings> {
    return toPublicSettings(await this.findRow(storeId));
  }

  /**
   * `GET /settings/manage`: what the signed-in staff member's role may see. Every staff role gets the module switches
   * the panel needs to decide what to show; only an ADMIN also gets the plan, rent and invoice counter.
   */
  async getForStaff(
    storeId: number,
    role: string,
  ): Promise<StaffStoreSettings | AdminStoreSettings> {
    return this.staffView(await this.findRow(storeId), role);
  }

  private staffView(
    row: StoreSettingsRow,
    role: string,
  ): StaffStoreSettings | AdminStoreSettings {
    const staff: StaffStoreSettings = {
      ...toPublicSettings(row),
      invoicePrefix: row.invoicePrefix,
      posPrefix: row.posPrefix,
      featureFlags: this.parseFlags(row.featureFlagsJson),
      rolePermissions: this.parseRolePermissions(row.rolePermissionsJson),
    };
    if (role !== 'ADMIN') return staff;
    return {
      ...staff,
      nextInvoiceSeq: row.nextInvoiceSeq,
      expiryRescueRulesJson: row.expiryRescueRulesJson,
      subscriptionPlan: row.subscriptionPlan,
      ownerName: row.ownerName,
      monthlyRent: row.monthlyRent,
      planExpiresAt: row.planExpiresAt,
      rentStatus: row.rentStatus,
    };
  }

  async update(dto: UpdateStoreSettingsDto, callerRole = 'ADMIN', storeId = 1) {
    const wantsPlanOrFlags =
      dto.subscriptionPlan !== undefined ||
      dto.featureFlags !== undefined ||
      dto.featureFlagsJson !== undefined;
    if (wantsPlanOrFlags && (callerRole !== 'ADMIN' || storeId !== 1)) {
      throw new ForbiddenException('Only Platform Super Admin can update subscription plan or store module toggles');
    }

    const wantsRolePerms =
      dto.rolePermissions !== undefined ||
      dto.rolePermissionsJson !== undefined;
    if (wantsRolePerms && callerRole !== 'ADMIN') {
      throw new ForbiddenException('Only Store Admin can update staff module permissions');
    }

    const current = await this.get(storeId);
    let nextPlan = current.subscriptionPlan;
    let nextFlags = current.featureFlags;
    let nextRolePerms = current.rolePermissions;

    if (dto.subscriptionPlan !== undefined) {
      const upper = dto.subscriptionPlan.trim().toUpperCase();
      if (upper === 'SILVER' || upper === 'GOLD' || upper === 'PREMIUM') {
        nextPlan = upper;
        if (!dto.featureFlags && !dto.featureFlagsJson) {
          nextFlags = { ...PLAN_PRESETS[upper] };
        }
      } else {
        nextPlan = upper || current.subscriptionPlan;
      }
    }

    if (dto.featureFlags !== undefined) {
      nextFlags = { ...nextFlags, ...dto.featureFlags };
    } else if (dto.featureFlagsJson !== undefined) {
      nextFlags = this.parseFlags(dto.featureFlagsJson);
    }

    if (dto.rolePermissions !== undefined) {
      nextRolePerms = {
        MANAGER: { ...nextRolePerms.MANAGER, ...(dto.rolePermissions.MANAGER ?? {}) },
        CASHIER: { ...nextRolePerms.CASHIER, ...(dto.rolePermissions.CASHIER ?? {}) },
        WAREHOUSE: { ...nextRolePerms.WAREHOUSE, ...(dto.rolePermissions.WAREHOUSE ?? {}) },
      };
    } else if (dto.rolePermissionsJson !== undefined) {
      nextRolePerms = this.parseRolePermissions(dto.rolePermissionsJson);
    }

    const updated = await this.prisma.storeSettings.update({
      where: { id: current.id },
      data: {
        ...(dto.storeName !== undefined ? { storeName: dto.storeName.trim() } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
        ...(dto.gstin !== undefined ? { gstin: dto.gstin.trim().toUpperCase() || null } : {}),
        ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode.trim() || '36' } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() || null } : {}),
        ...(dto.invoicePrefix !== undefined ? { invoicePrefix: dto.invoicePrefix.trim().toUpperCase() || 'ORD' } : {}),
        ...(dto.posPrefix !== undefined ? { posPrefix: dto.posPrefix.trim().toUpperCase() || 'POS' } : {}),
        ...(dto.tagline !== undefined ? { tagline: dto.tagline.trim() || null } : {}),
        ...(dto.footerNote !== undefined ? { footerNote: dto.footerNote.trim() || null } : {}),
        ...(dto.upiId !== undefined ? { upiId: dto.upiId.trim() || null } : {}),
        ...(dto.expiryRescueRulesJson !== undefined ? { expiryRescueRulesJson: dto.expiryRescueRulesJson } : {}),
        subscriptionPlan: nextPlan,
        featureFlagsJson: JSON.stringify(nextFlags),
        rolePermissionsJson: JSON.stringify(nextRolePerms),
      },
    });

    return this.staffView(updated, callerRole);
  }
}

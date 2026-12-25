import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { IsObject, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { isShopOpen, sellsOnline } from '../common/store-status';
import { UPI_ID_PATTERN } from '../common/upi-id';
import type { StoreSettings } from '@prisma/client';
import type { Numeric } from '../prisma/decimal-as-number';

type StoreSettingsRow = Numeric<StoreSettings>;
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_FEATURE_FLAGS,
  FeatureFlags,
  PLAN_PRESETS,
  RolePermissions,
  StaffModuleFlags,
  StaffRoleKey,
  parseFlags,
  parseRolePermissions,
  readFeatureFlags,
  readRolePermissions,
} from './module-flags';

export * from './module-flags';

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
  /** The store's web address: its shop is at `/s/<slug>`. */
  slug: string | null;
  /** False when the store has no online shop (its "Online Storefront" module is off). */
  onlineStore: boolean;
  /** False when it has no online shop, or is suspended or expired. */
  openForOrders: boolean;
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
    slug: row.slug,
    onlineStore: sellsOnline(row),
    openForOrders: isShopOpen(Number(row.id), row),
  };
}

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

  /** Online invoice prefix: 1 to 4 letters or digits, so `ORD/26-27/00001` stays within GST's 16 characters. */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{1,4}$/, { message: 'Online invoice prefix must be 1 to 4 letters or digits' })
  invoicePrefix?: string;

  /** POS bill prefix, same rules; must differ from the online prefix so the two series never share a number. */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{1,4}$/, { message: 'POS bill prefix must be 1 to 4 letters or digits' })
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
    @Optional() private readonly audit?: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const count = await this.platform.storeSettings.count();
      if (count === 0) {
        await this.platform.storeSettings.create({
          data: {
            slug: 'shopzone',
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
      featureFlags: parseFlags(row.featureFlagsJson),
      rolePermissions: parseRolePermissions(row.rolePermissionsJson),
    };
  }

  /**
   * The store behind a web address (`/s/<slug>`). Only the unique `slug` column counts: a store's name can be changed by
   * its owner to anything, so matching it would let one store take over another's address. An unknown address is a 404.
   */
  async resolveStoreBySlug(rawSlug: string) {
    const store = await this.platform.storeSettings.findUnique({
      where: { slug: rawSlug.trim().toLowerCase() },
    });
    if (!store?.slug) throw new NotFoundException('There is no store at this address');
    return {
      storeId: Number(store.id),
      slug: store.slug,
      storeName: store.storeName,
      tagline: store.tagline,
      rentStatus: store.rentStatus,
      onlineStore: sellsOnline(store),
      openForOrders: isShopOpen(Number(store.id), store),
      featureFlags: parseFlags(store.featureFlagsJson),
    };
  }

  /** `GET /settings`: contact details, the UPI id, the shop's address and whether it sells online. */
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
      featureFlags: parseFlags(row.featureFlagsJson),
      rolePermissions: parseRolePermissions(row.rolePermissionsJson),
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

  async update(dto: UpdateStoreSettingsDto, callerRole: string, storeId: number, platformAdmin: boolean, actorId?: number) {
    const wantsPlanOrFlags =
      dto.subscriptionPlan !== undefined ||
      dto.featureFlags !== undefined ||
      dto.featureFlagsJson !== undefined;
    if (wantsPlanOrFlags && !platformAdmin) {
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
      nextFlags = readFeatureFlags(dto.featureFlags, nextFlags);
    } else if (dto.featureFlagsJson !== undefined) {
      nextFlags = parseFlags(dto.featureFlagsJson);
    }

    if (dto.rolePermissions !== undefined) {
      nextRolePerms = readRolePermissions(dto.rolePermissions, nextRolePerms);
    } else if (dto.rolePermissionsJson !== undefined) {
      nextRolePerms = parseRolePermissions(dto.rolePermissionsJson);
    }

    // POS and online bills are separate GST series; the same prefix would let them share numbers. CN is credit notes.
    const nextInvoicePrefix = (dto.invoicePrefix?.trim() || current.invoicePrefix).toUpperCase();
    const nextPosPrefix = (dto.posPrefix?.trim() || current.posPrefix).toUpperCase();
    if (nextInvoicePrefix === nextPosPrefix || [nextInvoicePrefix, nextPosPrefix].includes('CN')) {
      throw new BadRequestException('Online and POS bill prefixes must differ from each other and from CN (credit notes)');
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

    const before = toPublicSettings(current);
    const after = toPublicSettings(updated);
    await this.audit?.log({
      actorId: actorId ?? null,
      actorRole: callerRole,
      // The UPI id decides where customers' money goes, so a change to it stands out in the log.
      action: before.upiId === after.upiId ? 'SETTINGS_UPDATE' : 'SETTINGS_UPI_CHANGE',
      entityType: 'STORE_SETTINGS',
      entityId: updated.id,
      before,
      after,
    });
    return this.staffView(updated, callerRole);
  }
}

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { DEFAULT_FEATURE_FLAGS, FeatureFlags, PLAN_PRESETS } from '../settings/settings.service';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenants.dto';

@Injectable()
export class TenantsService {
  // Creating and managing stores is the one job that is about every store, so it uses the platform client.
  constructor(private readonly prisma: PlatformPrismaService) {}

  private assertSuperAdmin(callerStoreId = 1, callerRole?: string) {
    if (callerRole !== Role.ADMIN || callerStoreId !== 1) {
      throw new ForbiddenException('Only platform Super Admin can manage tenant stores');
    }
  }

  private parseFlags(raw?: string | null): FeatureFlags {
    if (!raw) return { ...DEFAULT_FEATURE_FLAGS };
    try {
      return { ...DEFAULT_FEATURE_FLAGS, ...(JSON.parse(raw) as Partial<FeatureFlags>) };
    } catch {
      return { ...DEFAULT_FEATURE_FLAGS };
    }
  }

  async listTenants(callerStoreId = 1, callerRole?: string) {
    this.assertSuperAdmin(callerStoreId, callerRole);
    const stores = await this.prisma.storeSettings.findMany({ orderBy: { id: 'asc' } });

    const enriched = await Promise.all(
      stores.map(async (s) => {
        const [userCount, productCount, billCount] = await Promise.all([
          this.prisma.user.count({ where: { storeId: s.id, active: true } }),
          this.prisma.product.count({ where: { storeId: s.id, active: true } }),
          this.prisma.posBill.count({ where: { storeId: s.id } }),
        ]);
        return {
          ...s,
          id: Number(s.id),
          featureFlags: this.parseFlags(s.featureFlagsJson),
          stats: { userCount, productCount, billCount },
        };
      }),
    );
    return enriched;
  }

  async createTenant(dto: CreateTenantDto, callerStoreId = 1, callerRole?: string) {
    this.assertSuperAdmin(callerStoreId, callerRole);

    // A new store starts with no accounts, and the same email may hold an account in several stores, so there is
    // nothing to clash with.
    const email = dto.adminEmail.trim().toLowerCase();

    const planUpper = (dto.subscriptionPlan ?? 'GOLD').trim().toUpperCase();
    const plan =
      planUpper === 'SILVER' || planUpper === 'GOLD' || planUpper === 'PREMIUM'
        ? planUpper
        : 'GOLD';
    const flags = PLAN_PRESETS[plan];

    const validDays = dto.validDays ?? 30;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + validDays);

    const hashedPassword = await bcrypt.hash(dto.adminPassword, 10);

    return this.prisma.$transaction(async (tx) => {
      const store = await tx.storeSettings.create({
        data: {
          storeName: dto.storeName.trim(),
          legalName: dto.legalName?.trim() || dto.storeName.trim(),
          ownerName: dto.ownerName.trim(),
          phone: dto.phone?.trim() || null,
          email,
          gstin: dto.gstin?.trim().toUpperCase() || null,
          stateCode: dto.stateCode?.trim() || '36',
          address: dto.address?.trim() || null,
          invoicePrefix: 'ORD',
          posPrefix: 'POS',
          subscriptionPlan: plan,
          monthlyRent: dto.monthlyRent ?? (plan === 'PREMIUM' ? 1999 : plan === 'GOLD' ? 999 : 499),
          planExpiresAt: expiresAt,
          rentStatus: 'ACTIVE',
          featureFlagsJson: JSON.stringify(flags),
        },
      });

      const adminUser = await tx.user.create({
        data: {
          storeId: store.id,
          name: dto.ownerName.trim(),
          businessName: dto.storeName.trim(),
          email,
          phone: dto.phone?.trim() || null,
          gstin: dto.gstin?.trim().toUpperCase() || null,
          stateCode: dto.stateCode?.trim() || '36',
          password: hashedPassword,
          role: Role.ADMIN,
          active: true,
        },
        select: { id: true, name: true, email: true, role: true, storeId: true },
      });

      return {
        store: {
          ...store,
          id: Number(store.id),
          featureFlags: flags,
        },
        adminUser: {
          ...adminUser,
          id: Number(adminUser.id),
          storeId: Number(adminUser.storeId),
        },
      };
    });
  }

  async updateTenant(id: number, dto: UpdateTenantDto, callerStoreId = 1, callerRole?: string) {
    this.assertSuperAdmin(callerStoreId, callerRole);
    const store = await this.prisma.storeSettings.findUnique({ where: { id: BigInt(id) } });
    if (!store) throw new NotFoundException(`Tenant store #${id} not found`);

    let nextPlan = store.subscriptionPlan;
    let nextFlags = this.parseFlags(store.featureFlagsJson);
    if (dto.subscriptionPlan !== undefined) {
      const upper = dto.subscriptionPlan.trim().toUpperCase();
      if (upper === 'SILVER' || upper === 'GOLD' || upper === 'PREMIUM') {
        nextPlan = upper;
        if (!dto.featureFlags) nextFlags = { ...PLAN_PRESETS[upper] };
      }
    }
    if (dto.featureFlags) {
      nextFlags = { ...nextFlags, ...dto.featureFlags };
    }

    const updated = await this.prisma.storeSettings.update({
      where: { id: store.id },
      data: {
        ...(dto.storeName !== undefined ? { storeName: dto.storeName.trim() } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
        ...(dto.ownerName !== undefined ? { ownerName: dto.ownerName.trim() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.gstin !== undefined ? { gstin: dto.gstin.trim().toUpperCase() || null } : {}),
        ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode.trim() || '36' } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
        subscriptionPlan: nextPlan,
        featureFlagsJson: JSON.stringify(nextFlags),
        ...(dto.monthlyRent !== undefined ? { monthlyRent: dto.monthlyRent } : {}),
        ...(dto.rentStatus !== undefined ? { rentStatus: dto.rentStatus.trim().toUpperCase() } : {}),
        ...(dto.planExpiresAt !== undefined ? { planExpiresAt: new Date(dto.planExpiresAt) } : {}),
      },
    });

    return {
      ...updated,
      id: Number(updated.id),
      featureFlags: nextFlags,
    };
  }

  async renewTenant(id: number, days = 30, callerStoreId = 1, callerRole?: string) {
    this.assertSuperAdmin(callerStoreId, callerRole);
    const store = await this.prisma.storeSettings.findUnique({ where: { id: BigInt(id) } });
    if (!store) throw new NotFoundException(`Tenant store #${id} not found`);

    const baseDate = store.planExpiresAt && store.planExpiresAt > new Date() ? store.planExpiresAt : new Date();
    const nextExpiry = new Date(baseDate);
    nextExpiry.setDate(nextExpiry.getDate() + days);

    const updated = await this.prisma.storeSettings.update({
      where: { id: store.id },
      data: {
        planExpiresAt: nextExpiry,
        rentStatus: 'ACTIVE',
      },
    });

    return {
      ...updated,
      id: Number(updated.id),
      featureFlags: this.parseFlags(updated.featureFlagsJson),
    };
  }
}

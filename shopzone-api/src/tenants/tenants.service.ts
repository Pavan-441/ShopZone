import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { MailService, type MailRoute } from '../mail/mail.service';
import { isPlatformAdmin, type StoreIdentity } from '../common/store-scope';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import {
  PLAN_PRESETS,
  field,
  parseFlags,
  parseJson,
  readFeatureFlags,
} from '../settings/module-flags';
import {
  CreateTenantDto,
  SelfServeRenewDto,
  UpdatePlanPricesDto,
  UpdateTenantDto,
} from './dto/tenants.dto';

export interface PlanPrices {
  SILVER: number;
  GOLD: number;
  PREMIUM: number;
}

export const DEFAULT_PLAN_PRICES: PlanPrices = {
  SILVER: 499,
  GOLD: 999,
  PREMIUM: 1999,
};

/** The platform client inside a transaction. */
type PlatformTx = Parameters<
  Parameters<PlatformPrismaService['$transaction']>[0]
>[0];

@Injectable()
export class TenantsService {
  // Creating and managing stores is the one job that is about every store, so it uses the platform client.
  constructor(
    private readonly prisma: PlatformPrismaService,
    private readonly mail: MailService,
  ) {}

  /** A store row as the Super Admin sees it: no password hashes or mailbox secrets, just whether a mailbox is saved. */
  private toSafeStore<
    T extends {
      id: bigint;
      featureFlagsJson: string | null;
      locationPasswordHash: string | null;
      smtpPasswordEnc: string | null;
    },
  >(row: T) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- removed from the reply on purpose
    const { locationPasswordHash: _lph, smtpPasswordEnc, ...safe } = row;
    return {
      ...safe,
      id: Number(row.id),
      featureFlags: parseFlags(row.featureFlagsJson),
      mailboxConfigured: Boolean(smtpPasswordEnc),
    };
  }

  /** Mailbox fields to save, or `undefined` when the request does not touch the mailbox. */
  private mailboxData(dto: {
    smtpHost?: string;
    smtpPort?: number;
    smtpPassword?: string;
  }) {
    const host = dto.smtpHost?.trim();
    const password = dto.smtpPassword?.trim();
    if (!host && !password) return undefined;
    if (!host || !password) {
      throw new BadRequestException(
        'Mail server and app password are both needed to save the location mailbox',
      );
    }
    return {
      smtpHost: host,
      smtpPort: dto.smtpPort ?? 465,
      smtpPasswordEnc: this.mail.encryptPassword(password),
    };
  }

  /** A PIN must be unique among a store's active staff, because the PIN alone says who is unlocking the counter. */
  private async assertPinFree(
    storeId: bigint,
    pin: string,
    exceptUserId?: bigint,
  ) {
    const holders = await this.prisma.user.findMany({
      where: {
        storeId,
        active: true,
        passcodeHash: { not: null },
        ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
      },
      select: { passcodeHash: true },
    });
    for (const h of holders) {
      if (h.passcodeHash && (await bcrypt.compare(pin, h.passcodeHash))) {
        throw new ConflictException(
          'This PIN is already used by another staff member of the store',
        );
      }
    }
  }

  private assertSuperAdmin(caller: StoreIdentity) {
    if (!isPlatformAdmin(caller)) {
      throw new ForbiddenException(
        'Only platform Super Admin can manage tenant stores',
      );
    }
  }

  async listTenants(caller: StoreIdentity) {
    this.assertSuperAdmin(caller);
    const stores = await this.prisma.storeSettings.findMany({
      orderBy: { id: 'asc' },
    });

    const enriched = await Promise.all(
      stores.map(async (s) => {
        const [userCount, productCount, billCount] = await Promise.all([
          this.prisma.user.count({ where: { storeId: s.id, active: true } }),
          this.prisma.product.count({ where: { storeId: s.id, active: true } }),
          this.prisma.posBill.count({ where: { storeId: s.id } }),
        ]);
        return {
          ...this.toSafeStore(s),
          stats: { userCount, productCount, billCount },
        };
      }),
    );
    return enriched;
  }

  async createTenant(dto: CreateTenantDto, caller: StoreIdentity) {
    this.assertSuperAdmin(caller);

    const locEmail = dto.locationEmail.trim().toLowerCase();
    const existingLoc = await this.prisma.storeSettings.findFirst({
      where: { locationEmail: locEmail },
    });
    if (existingLoc) {
      throw new ConflictException(
        `Location email ${locEmail} is already assigned to another store`,
      );
    }
    const mailbox = this.mailboxData(dto);

    const planUpper = (dto.subscriptionPlan ?? 'GOLD').trim().toUpperCase();
    const plan =
      planUpper === 'SILVER' || planUpper === 'GOLD' || planUpper === 'PREMIUM'
        ? planUpper
        : 'GOLD';
    const flags = PLAN_PRESETS[plan];

    const planPrices =
      dto.monthlyRent !== undefined
        ? DEFAULT_PLAN_PRICES
        : await this.getPlanPrices();
    const validDays = dto.validDays ?? 30;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + validDays);

    const ownerPinHash = await bcrypt.hash(dto.ownerPasscode, 10);
    const locationPasswordHash = await bcrypt.hash(
      dto.locationPassword.trim(),
      10,
    );

    return this.prisma.$transaction(async (tx) => {
      const baseSlug = dto.storeName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const slugExists = baseSlug
        ? await tx.storeSettings.findFirst({ where: { slug: baseSlug } })
        : null;
      const slug = slugExists
        ? `${baseSlug}-${Date.now().toString().slice(-4)}`
        : baseSlug || null;

      const created = await tx.storeSettings.create({
        data: {
          slug,
          storeName: dto.storeName.trim(),
          legalName: dto.legalName?.trim() || dto.storeName.trim(),
          ownerName: dto.ownerName.trim(),
          phone: dto.phone?.trim() || null,
          // The store's contact email (shown on bills) starts as the location email; the owner can change it.
          email: locEmail,
          gstin: dto.gstin?.trim().toUpperCase() || null,
          stateCode: dto.stateCode?.trim() || '36',
          address: dto.address?.trim() || null,
          invoicePrefix: 'ORD',
          posPrefix: 'POS',
          subscriptionPlan: plan,
          monthlyRent: dto.monthlyRent ?? planPrices[plan],
          planExpiresAt: expiresAt,
          rentStatus: 'ACTIVE',
          featureFlagsJson: JSON.stringify(flags),
          locationName: dto.locationName?.trim() || null,
          locationEmail: locEmail,
          locationPasswordHash,
          locationAddress: dto.locationAddress?.trim() || null,
          ...(mailbox ?? {}),
        },
      });
      // A name with no Latin letters or digits gives no slug, but a store without one has no web address.
      const store = created.slug
        ? created
        : await tx.storeSettings.update({
            where: { id: created.id },
            data: { slug: `store-${created.id}` },
          });

      // The owner has no email or password: they unlock the counter with this PIN after the location sign-in.
      const adminUser = await tx.user.create({
        data: {
          storeId: store.id,
          name: dto.ownerName.trim(),
          businessName: dto.storeName.trim(),
          phone: dto.phone?.trim() || null,
          gstin: dto.gstin?.trim().toUpperCase() || null,
          stateCode: dto.stateCode?.trim() || '36',
          passcodeHash: ownerPinHash,
          role: Role.ADMIN,
          active: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          storeId: true,
        },
      });

      return {
        store: this.toSafeStore(store),
        adminUser: {
          ...adminUser,
          id: Number(adminUser.id),
          storeId: Number(adminUser.storeId),
        },
      };
    });
  }

  async updateTenant(id: number, dto: UpdateTenantDto, caller: StoreIdentity) {
    this.assertSuperAdmin(caller);
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(id) },
    });
    if (!store) throw new NotFoundException(`Tenant store #${id} not found`);

    let nextPlan = store.subscriptionPlan;
    let nextFlags = parseFlags(store.featureFlagsJson);
    if (dto.subscriptionPlan !== undefined) {
      const upper = dto.subscriptionPlan.trim().toUpperCase();
      if (upper === 'SILVER' || upper === 'GOLD' || upper === 'PREMIUM') {
        nextPlan = upper;
        if (!dto.featureFlags) nextFlags = { ...PLAN_PRESETS[upper] };
      }
    }
    if (dto.featureFlags) {
      nextFlags = readFeatureFlags(dto.featureFlags, nextFlags);
    }

    const nextLocEmail =
      dto.locationEmail !== undefined
        ? dto.locationEmail.trim().toLowerCase() || null
        : undefined;
    if (nextLocEmail) {
      const conflictLoc = await this.prisma.storeSettings.findFirst({
        where: { locationEmail: nextLocEmail, id: { not: store.id } },
      });
      if (conflictLoc) {
        throw new ConflictException(
          `Location email ${nextLocEmail} is already assigned to another store`,
        );
      }
    }
    // A saved mailbox belongs to the old address, so changing the location email drops it unless a new one is given.
    const emailChanged =
      nextLocEmail !== undefined && nextLocEmail !== store.locationEmail;
    const mailbox = this.mailboxData(dto);
    const mailboxUpdate =
      mailbox ??
      (dto.clearMailbox || emailChanged
        ? { smtpHost: null, smtpPort: null, smtpPasswordEnc: null }
        : {});
    const nextLocPasswordHash =
      dto.locationPassword && dto.locationPassword.trim()
        ? await bcrypt.hash(dto.locationPassword.trim(), 10)
        : undefined;

    const updated = await this.prisma.storeSettings.update({
      where: { id: store.id },
      data: {
        ...(dto.storeName !== undefined
          ? { storeName: dto.storeName.trim() }
          : {}),
        ...(dto.legalName !== undefined
          ? { legalName: dto.legalName.trim() }
          : {}),
        ...(dto.ownerName !== undefined
          ? { ownerName: dto.ownerName.trim() || null }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.gstin !== undefined
          ? { gstin: dto.gstin.trim().toUpperCase() || null }
          : {}),
        ...(dto.stateCode !== undefined
          ? { stateCode: dto.stateCode.trim() || '36' }
          : {}),
        ...(dto.address !== undefined
          ? { address: dto.address.trim() || null }
          : {}),
        ...(dto.locationName !== undefined
          ? { locationName: dto.locationName.trim() || null }
          : {}),
        ...(nextLocEmail !== undefined ? { locationEmail: nextLocEmail } : {}),
        ...(nextLocPasswordHash !== undefined
          ? { locationPasswordHash: nextLocPasswordHash }
          : {}),
        ...(dto.locationAddress !== undefined
          ? { locationAddress: dto.locationAddress.trim() || null }
          : {}),
        ...mailboxUpdate,
        subscriptionPlan: nextPlan,
        featureFlagsJson: JSON.stringify(nextFlags),
        ...(dto.monthlyRent !== undefined
          ? { monthlyRent: dto.monthlyRent }
          : {}),
        ...(dto.rentStatus !== undefined
          ? { rentStatus: dto.rentStatus.trim().toUpperCase() }
          : {}),
        ...(dto.planExpiresAt !== undefined
          ? { planExpiresAt: new Date(dto.planExpiresAt) }
          : {}),
      },
    });

    if (dto.ownerPasscode) {
      const owner = await this.prisma.user.findFirst({
        where: { storeId: store.id, role: Role.ADMIN },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      if (!owner)
        throw new NotFoundException(`Store #${id} has no owner account`);
      await this.assertPinFree(store.id, dto.ownerPasscode, owner.id);
      await this.prisma.user.update({
        where: { id: owner.id },
        data: {
          passcodeHash: await bcrypt.hash(dto.ownerPasscode, 10),
          active: true,
        },
      });
    }

    return this.toSafeStore(updated);
  }

  /**
   * Adds paid days to a store. Any renewal request the store has waiting is closed as accepted in the same step, so
   * accepting it later cannot add the days a second time.
   */
  async renewTenant(id: number, days = 30, caller: StoreIdentity) {
    this.assertSuperAdmin(caller);
    const updated = await this.prisma.$transaction(async (tx) => {
      const store = await this.extendPlan(tx, BigInt(id), days);
      await this.closePendingRequests(tx, store.id);
      return store;
    });
    return this.toSafeStore(updated);
  }

  /** Extends from the current expiry, or from today when the plan has already run out, and makes the store active. */
  private async extendPlan(tx: PlatformTx, storeId: bigint, days: number) {
    const store = await tx.storeSettings.findUnique({
      where: { id: storeId },
    });
    if (!store)
      throw new NotFoundException(`Tenant store #${storeId} not found`);

    const now = new Date();
    const nextExpiry = new Date(
      store.planExpiresAt && store.planExpiresAt > now
        ? store.planExpiresAt
        : now,
    );
    nextExpiry.setDate(nextExpiry.getDate() + days);

    return tx.storeSettings.update({
      where: { id: store.id },
      data: { planExpiresAt: nextExpiry, rentStatus: 'ACTIVE' },
    });
  }

  private closePendingRequests(tx: PlatformTx, storeId: bigint) {
    return tx.contact.updateMany({
      where: { requestStoreId: storeId, requestStatus: 'PENDING' },
      data: { requestStatus: 'ACCEPTED', decidedAt: new Date() },
    });
  }

  /** Accepts a store owner's renewal request: the store gets the days it asked for. */
  async acceptRenewal(requestId: number, caller: StoreIdentity) {
    this.assertSuperAdmin(caller);
    const updated = await this.prisma.$transaction(async (tx) => {
      const request = await this.decideRequest(tx, requestId, 'ACCEPTED');
      const store = await this.extendPlan(tx, request.storeId, request.days);
      await this.closePendingRequests(tx, store.id);
      return store;
    });
    return this.toSafeStore(updated);
  }

  /** Declines a store owner's renewal request. The store keeps its current plan and expiry date. */
  async declineRenewal(
    requestId: number,
    reason: string | undefined,
    caller: StoreIdentity,
  ) {
    this.assertSuperAdmin(caller);
    await this.prisma.$transaction((tx) =>
      this.decideRequest(tx, requestId, 'DECLINED', reason?.trim() || null),
    );
    return { id: requestId, requestStatus: 'DECLINED' as const };
  }

  /**
   * Moves a request out of PENDING. The status is part of the update's condition, so when two people decide at the
   * same moment only one of them succeeds.
   */
  private async decideRequest(
    tx: PlatformTx,
    requestId: number,
    requestStatus: 'ACCEPTED' | 'DECLINED',
    decisionNote: string | null = null,
  ) {
    const { count } = await tx.contact.updateMany({
      where: { id: BigInt(requestId), requestStatus: 'PENDING' },
      data: { requestStatus, decisionNote, decidedAt: new Date() },
    });
    const request = await tx.contact.findUnique({
      where: { id: BigInt(requestId) },
      select: { requestStoreId: true, requestDays: true, requestStatus: true },
    });
    if (!request?.requestStoreId)
      throw new NotFoundException(`Renewal request #${requestId} not found`);
    if (count === 0)
      throw new ConflictException(
        `This request was already ${(request.requestStatus ?? '').toLowerCase()}`,
      );
    return { storeId: request.requestStoreId, days: request.requestDays ?? 30 };
  }

  /** A store's newest renewal request, for its owner to see the outcome. The message itself belongs to store 1. */
  async latestRenewalRequest(storeId: number) {
    const request = await this.prisma.contact.findFirst({
      where: { requestStoreId: BigInt(storeId) },
      orderBy: { id: 'desc' },
      select: {
        requestStatus: true,
        requestDays: true,
        paymentRef: true,
        decisionNote: true,
        decidedAt: true,
        createdAt: true,
      },
    });
    return { request };
  }

  /** Sends a test email for a store, so the Super Admin can check its mailbox (or the platform account) works. */
  async sendTestEmail(
    id: number,
    to: string | undefined,
    caller: StoreIdentity,
  ) {
    this.assertSuperAdmin(caller);
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(id) },
      select: { storeName: true, locationEmail: true },
    });
    if (!store) throw new NotFoundException(`Tenant store #${id} not found`);
    const recipient = to?.trim() || store.locationEmail;
    if (!recipient)
      throw new BadRequestException(
        'This store has no location email to send to',
      );
    const route = await this.mail.sendForStore(id, {
      to: recipient,
      subject: `Test email from ${store.storeName}`,
      text: `This is a test from ShopZone. If you can read it, emails from ${store.storeName} are working.`,
    });
    const messages: Record<MailRoute, string> = {
      'store-mailbox': `Sent to ${recipient} from the store's own mailbox.`,
      platform: `Sent to ${recipient} through the platform mail account (replies go to the location email).`,
      'not-configured':
        'Not sent: this store has no mailbox saved and the platform mail account (SMTP_*) is not set.',
      failed:
        'Not sent: the mail server refused it. Check the server, port and app password, then try again.',
    };
    return {
      sent: route === 'store-mailbox' || route === 'platform',
      route,
      message: messages[route],
    };
  }

  async getPlanPrices(): Promise<PlanPrices> {
    const root = await this.prisma.storeSettings.findUnique({
      where: { id: 1n },
      select: { planPricesJson: true },
    });
    const saved = parseJson(root?.planPricesJson);
    const price = (plan: keyof PlanPrices): number => {
      const value = field(saved, plan);
      return typeof value === 'number' ? value : DEFAULT_PLAN_PRICES[plan];
    };
    return {
      SILVER: price('SILVER'),
      GOLD: price('GOLD'),
      PREMIUM: price('PREMIUM'),
    };
  }

  async updatePlanPrices(dto: UpdatePlanPricesDto, caller: StoreIdentity) {
    this.assertSuperAdmin(caller);
    const prices: PlanPrices = {
      SILVER: dto.SILVER,
      GOLD: dto.GOLD,
      PREMIUM: dto.PREMIUM,
    };
    await this.prisma.storeSettings.update({
      where: { id: 1n },
      data: { planPricesJson: JSON.stringify(prices) },
    });
    return prices;
  }

  /**
   * A store owner asks the platform owner to renew. No payment is taken here, so nothing is extended: the request
   * lands in the Super Admin's inquiries, who accepts it once paid or declines it. A store has one request waiting at
   * a time; asking again only adds a payment reference to it.
   */
  async requestRenewal(
    storeId: number,
    owner: { email: string; name: string },
    dto: SelfServeRenewDto,
  ) {
    if (storeId <= 1) {
      throw new ForbiddenException(
        'Root platform store does not require subscription renewal',
      );
    }
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
    });
    if (!store) throw new NotFoundException(`Store #${storeId} not found`);

    const ref = dto.paymentRef?.trim() || null;
    const waiting = await this.prisma.contact.findFirst({
      where: { requestStoreId: store.id, requestStatus: 'PENDING' },
      orderBy: { id: 'desc' },
      select: { id: true, requestDays: true },
    });
    const days = waiting?.requestDays ?? dto.days ?? 30;
    const expiry = store.planExpiresAt
      ? store.planExpiresAt.toISOString().slice(0, 10)
      : 'not set';
    const message = [
      `${store.storeName} asks to renew for ${days} days.`,
      `Plan: ${store.subscriptionPlan}. Monthly rent: ${store.monthlyRent}. Expires: ${expiry}. Status: ${store.rentStatus}.`,
      ref
        ? `Payment reference given by the owner: ${ref} (check it before renewing).`
        : 'No payment reference given.',
    ].join('\n');

    if (waiting) {
      if (ref) {
        await this.prisma.contact.updateMany({
          where: { id: waiting.id, requestStatus: 'PENDING' },
          data: { paymentRef: ref, message },
        });
      }
      return {
        requested: true,
        message: ref
          ? 'Payment reference added to the request you already sent.'
          : 'Your request is already with the platform owner, waiting for a decision.',
      };
    }

    await this.prisma.contact.create({
      data: {
        storeId: BigInt(1),
        name: owner.name.slice(0, 255),
        email: (owner.email || store.locationEmail || '').slice(0, 255),
        subject: `Renewal request: ${store.storeName} (store #${storeId})`,
        message,
        requestStoreId: store.id,
        requestDays: days,
        requestStatus: 'PENDING',
        paymentRef: ref,
      },
    });
    return {
      requested: true,
      message:
        'Renewal requested. The platform owner will confirm your payment and renew the store.',
    };
  }
}

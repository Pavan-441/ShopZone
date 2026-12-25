import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Role } from '../common/enums/role.enum';
import { isDevOrTest, jwtSecret } from '../common/security/jwt-secret';
import { DEFAULT_STORE_ID } from '../common/store-context';
import { isRole, type TokenScope } from '../common/store-scope';
import { isStoreOpen, sellsOnline } from '../common/store-status';
import { parseCustomRole } from '../settings/module-flags';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { MailService } from '../mail/mail.service';
import type { AttemptLimit } from './attempt-limit';
import { AuthThrottleService } from './auth-throttle.service';
import {
  CounterOwnerLoginDto,
  ForgotAdminPasswordDto,
  LoginDto,
  PasscodeLoginDto,
  RegisterDto,
  ResetAdminPasswordDto,
} from './dto/auth.dto';

/**
 * Older builds gave every store owner this PIN on startup. It is never assigned any more; owners who still have it
 * lose it on the next start and set their own PIN after signing in with their email and password.
 */
const LEGACY_DEFAULT_PIN = '33333';
const LOCATION_TOKEN_TTL = '30d';

/** Every password sign-in: 5 wrong passwords within 15 minutes lock that account's sign-in for a minute. */
const PASSWORD_LIMIT: AttemptLimit = {
  max: 5,
  windowMs: 15 * 60_000,
  lockMs: 60_000,
};
/** Wrong PINs on one activated counter, and on all counters of a store together. */
const DEVICE_PIN_LIMIT: AttemptLimit = {
  max: 6,
  windowMs: 15 * 60_000,
  lockMs: 5 * 60_000,
};
const STORE_PIN_LIMIT: AttemptLimit = {
  max: 12,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000,
};
const PASSWORD_LOCKED = 'Too many failed login attempts.';

const CUSTOMER_RESET_ROLES: string[] = [Role.CUSTOMER, Role.B2B_BUYER];
const STAFF_ROLES: readonly Role[] = [
  Role.CASHIER,
  Role.WAREHOUSE,
  Role.MANAGER,
  Role.ADMIN,
];
const GENERIC_OTP_MESSAGE =
  'If an account matches this email, a 6-digit verification OTP has been generated (valid for 10 minutes).';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    // Logging in, registering and the admin seed happen before a store is set, so they use the platform client
    // and always name the store explicitly.
    private readonly prisma: PlatformPrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly throttle: AuthThrottleService,
    private readonly mail: MailService,
  ) {}

  /**
   * Seeds the default ADMIN account into the `user` table on startup if missing (closes SEC-04).
   */
  async onModuleInit(): Promise<void> {
    const adminEmail = this.config.get<string>('ADMIN_EMAIL');
    const adminPassword = this.config.get<string>('ADMIN_PASSWORD');
    if (!adminEmail || !adminPassword) return;

    try {
      const existing = await this.prisma.user.findUnique({
        where: {
          storeId_email: {
            storeId: BigInt(DEFAULT_STORE_ID),
            email: adminEmail,
          },
        },
      });
      if (!existing) {
        const hashedPassword = await bcrypt.hash(adminPassword, 10);
        await this.prisma.user.create({
          data: {
            name: 'Store Admin',
            email: adminEmail,
            password: hashedPassword,
            role: Role.ADMIN,
            active: true,
          },
        });
        this.logger.log(`Seeded admin account: ${adminEmail}`);
      } else if (existing.role !== String(Role.ADMIN)) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { role: Role.ADMIN },
        });
      }

      await this.clearLegacyDefaultPins();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Skipping admin seed (DB unavailable at startup): ${msg}`,
      );
    }
  }

  /** Removes the old shared default PIN from every owner account that still has it. */
  private async clearLegacyDefaultPins(): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, passcodeHash: { not: null } },
      select: { id: true, passcodeHash: true },
    });
    const stale: bigint[] = [];
    for (const admin of admins) {
      if (
        admin.passcodeHash &&
        (await bcrypt.compare(LEGACY_DEFAULT_PIN, admin.passcodeHash))
      )
        stale.push(admin.id);
    }
    if (stale.length === 0) return;
    await this.prisma.user.updateMany({
      where: { id: { in: stale } },
      data: { passcodeHash: null },
    });
    this.logger.warn(
      `Removed the old default PIN from ${stale.length} owner account(s); they must sign in with email and password and set a PIN`,
    );
  }

  /** Creates a customer account in `storeId`. The same email can have a separate account in every store. */
  async register(dto: RegisterDto, storeId = DEFAULT_STORE_ID) {
    await this.assertCanJoin(storeId);
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { storeId_email: { storeId: BigInt(storeId), email } },
    });
    if (existing) {
      throw new ConflictException(`User already exists with email ${email}`);
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        email,
        password: hashedPassword,
        role: Role.CUSTOMER,
        cart: { create: {} },
      },
      include: { cart: true },
    });

    const accessToken = this.signToken(user, storeId, 'store');
    return {
      message: 'Registered Successfully',
      accessToken,
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      storeId,
      cartId: user.cart[0]?.id,
    };
  }

  /**
   * Customer login: only an account of this store (`storeId`, default the first store) can sign in. Customers of a
   * suspended store can still sign in to read their past orders; `OrdersService` refuses new ones.
   */
  async login(dto: LoginDto, storeId = DEFAULT_STORE_ID) {
    const user = await this.withPasswordLimit(
      `login:${storeId}:${this.emailKey(dto.email)}`,
      () =>
        this.verifyCredentials(dto.email, dto.password, {
          storeHint: storeId,
          strict: true,
        }),
    );
    let cart = user.cart[0];
    if (!cart) {
      cart = await this.prisma.cart.create({ data: { userId: user.id } });
    }

    const accessToken = this.signToken(user, Number(user.storeId), 'store');
    return {
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      storeId,
      cartId: cart.id,
      message: 'Login successful',
      accessToken,
    };
  }

  async loginSuperAdmin(dto: LoginDto) {
    const emailKey = this.emailKey(dto.email);
    const user = await this.withPasswordLimit(
      this.staffKey(emailKey),
      () =>
        this.verifyCredentials(dto.email, dto.password, {
          roles: [Role.ADMIN],
          storeHint: DEFAULT_STORE_ID,
          strict: true,
        }),
      () =>
        this.logAuthAudit(
          DEFAULT_STORE_ID,
          'SUPER_ADMIN_LOGIN_FAILED',
          emailKey,
        ),
    );
    await this.logAuthAudit(
      DEFAULT_STORE_ID,
      'SUPER_ADMIN_LOGIN_SUCCESS',
      emailKey,
      Number(user.id),
      user.role,
    );
    return this.buildStaffResponse(user, DEFAULT_STORE_ID, 'platform');
  }

  private emailKey(email: string): string {
    return email.trim().toLowerCase();
  }

  /** One count per email across every staff sign-in route, so guesses cannot be spread over the different routes. */
  private staffKey(emailKey: string): string {
    return `login:staff:${emailKey}`;
  }

  /**
   * Runs a password check under the account's lockout. The try is counted before the check and given back only when it
   * succeeds (see `takeAttempt`), so every password sign-in route must go through here.
   */
  private async withPasswordLimit<T>(
    key: string,
    check: () => Promise<T>,
    onFailure?: () => Promise<void>,
  ): Promise<T> {
    await this.throttle.takeAttempt(key, PASSWORD_LIMIT, PASSWORD_LOCKED);
    try {
      const result = await check();
      await this.throttle.releaseAttempt(key, PASSWORD_LIMIT);
      return result;
    } catch (err) {
      await onFailure?.();
      throw err;
    }
  }

  private async logAuthAudit(
    storeId: number,
    action: string,
    email: string,
    userId?: number,
    role?: string,
  ) {
    try {
      await this.prisma.auditLog.create({
        data: {
          storeId: BigInt(storeId),
          actorId: userId ? BigInt(userId) : null,
          actorRole: role || 'ADMIN',
          action,
          entityType: 'AUTH',
          entityId: email,
        },
      });
    } catch {
      // Non-blocking audit log
    }
  }

  async loginAdmin(dto: LoginDto, storeHint?: number) {
    const emailKey = this.emailKey(dto.email);
    const user = await this.withPasswordLimit(
      this.staffKey(emailKey),
      () =>
        this.verifyStoreStaff(dto, [Role.ADMIN, Role.MANAGER], storeHint),
      () => this.logAuthAudit(storeHint ?? 1, 'ADMIN_LOGIN_FAILED', emailKey),
    );
    const storeId = Number(user.storeId);
    await this.assertStoreActive(storeId);
    await this.logAuthAudit(
      storeId,
      'ADMIN_LOGIN_SUCCESS',
      emailKey,
      Number(user.id),
      user.role,
    );
    return this.buildStaffResponse(user, storeId, 'store');
  }

  /** Staff credentials for a store sign-in. The Super Admin's account is refused here: it has its own portal. */
  private async verifyStoreStaff(
    dto: LoginDto,
    roles: readonly Role[],
    storeHint?: number,
  ) {
    const user = await this.verifyCredentials(dto.email, dto.password, {
      roles,
      storeHint,
    });
    if (user.role === String(Role.ADMIN) && Number(user.storeId) === DEFAULT_STORE_ID)
      throw new UnauthorizedException('Invalid credentials');
    return user;
  }

  /**
   * Sends a reset code: by email from the store (its own mailbox or the platform account, see MailService), else to
   * `OTP_WEBHOOK_URL`. With neither, a development server logs the code; any other server only logs, by account id,
   * that it was not delivered.
   */
  private async deliverOtpNotification(
    email: string,
    otp: string,
    scope: 'staff' | 'customer',
    storeId: number,
    account: string,
  ): Promise<void> {
    const route = await this.mail.sendForStore(storeId, {
      to: email,
      subject: `Your verification code: ${otp}`,
      text: [
        `Your verification code is ${otp}.`,
        'It is valid for 10 minutes. Enter it with your new password to finish resetting it.',
        'If you did not ask to reset your password, ignore this email; your password has not changed.',
      ].join('\n\n'),
    });
    if (route === 'store-mailbox' || route === 'platform') return;

    const webhookUrl = this.config.get<string>('OTP_WEBHOOK_URL')?.trim();
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, otp, scope, ttlMinutes: 10 }),
        });
        return;
      } catch (err) {
        this.logger.warn(
          `Failed to deliver OTP via OTP_WEBHOOK_URL: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    if (this.echoOtp()) {
      this.logger.log(`[OTP:${scope}] Verification code for ${account}: ${otp}`);
    } else {
      this.logger.error(
        `[OTP:${scope}] No email or webhook could deliver the reset code for ${account}`,
      );
    }
  }

  /** Reset codes are only echoed back when the server is explicitly running in development or test. */
  private echoOtp(): boolean {
    return isDevOrTest(process.env.NODE_ENV);
  }

  /** Owner and manager accounts that can reset their password by email (never the Super Admin's). */
  private resettableStaff(email: string) {
    return this.prisma.user.findMany({
      where: {
        email,
        active: true,
        role: { in: [Role.ADMIN, Role.MANAGER] },
        NOT: { storeId: BigInt(DEFAULT_STORE_ID), role: Role.ADMIN },
      },
      orderBy: { id: 'asc' },
      select: { id: true, storeId: true, role: true },
    });
  }

  async forgotAdminPassword(dto: ForgotAdminPasswordDto) {
    const email = this.emailKey(dto.email);
    const user = (await this.resettableStaff(email)).at(0);
    const locStore = !user
      ? await this.prisma.storeSettings.findFirst({
          where: { locationEmail: email },
          select: { id: true, storeName: true },
        })
      : null;
    if (!user && !locStore) {
      return { message: GENERIC_OTP_MESSAGE };
    }
    const otp = await this.throttle.issueResetCode(`staff:${email}`);
    // Too many codes or wrong guesses lately: same answer as for an unknown email, so nothing is revealed.
    if (!otp) return { message: GENERIC_OTP_MESSAGE };
    await this.deliverOtpNotification(
      email,
      otp,
      'staff',
      Number(user?.storeId ?? locStore?.id ?? DEFAULT_STORE_ID),
      user ? `user #${user.id}` : `the location of store #${locStore?.id}`,
    );
    return {
      message: GENERIC_OTP_MESSAGE,
      ...(this.echoOtp() ? { devOtp: otp } : {}),
    };
  }

  /**
   * Sets a new password with an emailed code. When the email has an account in several stores and `storeId` is not
   * given, nothing changes yet: the reply lists the stores in `chooseStore` (only someone holding the right code sees
   * it) and the same code is sent again with the chosen `storeId`.
   */
  async resetAdminPassword(dto: ResetAdminPasswordDto) {
    const email = this.emailKey(dto.email);
    const codeKey = `staff:${email}`;
    await this.throttle.verifyResetCode(codeKey, dto.otp);

    const accounts = await this.resettableStaff(email);
    if (accounts.length > 1 && dto.storeId === undefined) {
      const stores = await this.prisma.storeSettings.findMany({
        where: { id: { in: accounts.map((a) => a.storeId) } },
        select: { id: true, storeName: true },
        orderBy: { id: 'asc' },
      });
      return {
        message:
          'This email has an account in more than one store. Choose the store to reset.',
        chooseStore: stores.map((s) => ({
          storeId: Number(s.id),
          storeName: s.storeName,
        })),
      };
    }
    const user =
      dto.storeId === undefined
        ? accounts.at(0)
        : accounts.find((a) => Number(a.storeId) === dto.storeId);
    if (!user && accounts.length > 0)
      throw new BadRequestException('Account not found');

    await this.throttle.consumeResetCode(codeKey, dto.otp);
    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);
    if (user) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { password: hashedPassword, tokenVersion: { increment: 1 } },
      });
      await this.logAuthAudit(
        Number(user.storeId),
        'ADMIN_PASSWORD_RESET',
        email,
        Number(user.id),
        user.role,
      );
      return { message: 'Password updated successfully. You can now sign in.' };
    }
    const locStore = await this.prisma.storeSettings.findFirst({
      where: { locationEmail: email },
      select: { id: true },
    });
    if (locStore) {
      await this.prisma.storeSettings.update({
        where: { id: locStore.id },
        data: { locationPasswordHash: hashedPassword },
      });
      await this.logAuthAudit(
        Number(locStore.id),
        'LOCATION_PASSWORD_RESET',
        email,
      );
      return {
        message: 'Location password updated successfully. You can now sign in.',
      };
    }
    throw new BadRequestException('Account not found');
  }

  async forgotCustomerPassword(
    dto: ForgotAdminPasswordDto,
    storeId = DEFAULT_STORE_ID,
  ) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { storeId_email: { storeId: BigInt(storeId), email } },
      select: { id: true, active: true, role: true },
    });
    if (!user || !user.active || !CUSTOMER_RESET_ROLES.includes(user.role)) {
      return { message: GENERIC_OTP_MESSAGE };
    }
    const otp = await this.throttle.issueResetCode(`cust:${storeId}:${email}`);
    if (!otp) return { message: GENERIC_OTP_MESSAGE };
    await this.deliverOtpNotification(
      email,
      otp,
      'customer',
      storeId,
      `user #${user.id}`,
    );
    return {
      message: GENERIC_OTP_MESSAGE,
      ...(this.echoOtp() ? { devOtp: otp } : {}),
    };
  }

  async resetCustomerPassword(
    dto: ResetAdminPasswordDto,
    storeId = DEFAULT_STORE_ID,
  ) {
    const email = dto.email.trim().toLowerCase();
    await this.throttle.consumeResetCode(`cust:${storeId}:${email}`, dto.otp);
    const user = await this.prisma.user.findUnique({
      where: { storeId_email: { storeId: BigInt(storeId), email } },
      select: { id: true, active: true, role: true },
    });
    if (!user || !user.active || !CUSTOMER_RESET_ROLES.includes(user.role)) {
      throw new BadRequestException('Customer account not found');
    }
    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword, tokenVersion: { increment: 1 } },
    });
    await this.logAuthAudit(
      storeId,
      'CUSTOMER_PASSWORD_RESET',
      email,
      Number(user.id),
      user.role,
    );
    return { message: 'Password updated successfully. You can now sign in.' };
  }

  async loginStaff(dto: LoginDto, storeHint?: number) {
    const user = await this.withPasswordLimit(
      this.staffKey(this.emailKey(dto.email)),
      () => this.verifyStoreStaff(dto, STAFF_ROLES, storeHint),
    );
    const storeId = Number(user.storeId);
    await this.assertStoreActive(storeId);
    return this.buildStaffResponse(user, storeId, 'store');
  }

  async listActiveStores() {
    const stores = await this.prisma.storeSettings.findMany({
      where: { rentStatus: { not: 'SUSPENDED' } },
      select: { id: true, storeName: true, slug: true },
      orderBy: { id: 'asc' },
    });
    return stores.map((s) => ({
      id: Number(s.id),
      storeName: s.storeName,
      slug: s.slug,
    }));
  }

  /** Activates a counter. Shares the staff lockout, because the fallback below accepts an owner's own password. */
  async loginLocation(dto: LoginDto) {
    return this.withPasswordLimit(
      this.staffKey(this.emailKey(dto.email)),
      () => this.activateLocation(dto),
    );
  }

  private async activateLocation(dto: LoginDto) {
    const email = this.emailKey(dto.email);
    const store = await this.prisma.storeSettings.findFirst({
      where: { locationEmail: email },
      select: {
        id: true,
        storeName: true,
        locationName: true,
        locationEmail: true,
        locationPasswordHash: true,
      },
    });

    if (store) {
      if (
        !store.locationPasswordHash ||
        !(await bcrypt.compare(dto.password, store.locationPasswordHash))
      ) {
        throw new UnauthorizedException('Invalid location email or password');
      }
      await this.assertStoreActive(Number(store.id));
      return {
        locationToken: this.signLocationToken(Number(store.id)),
        storeId: Number(store.id),
        storeName: store.storeName,
        locationName: store.locationName || store.storeName,
        locationEmail: store.locationEmail || email,
      };
    }

    // Legacy fallback only when a store has not yet configured dedicated location credentials
    const user = await this.verifyCredentials(dto.email, dto.password, {
      strict: false,
    });
    if (user.role !== String(Role.ADMIN) &&
      user.role !== String(Role.MANAGER)) {
      throw new UnauthorizedException('Invalid location credentials');
    }
    const storeId = Number(user.storeId ?? DEFAULT_STORE_ID);
    const s = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: { storeName: true, locationName: true, locationEmail: true },
    });
    if (s?.locationEmail) {
      throw new UnauthorizedException(
        'Use the dedicated Location Email & Password for POS terminal login',
      );
    }
    await this.assertStoreActive(storeId);
    return {
      locationToken: this.signLocationToken(storeId),
      storeId,
      storeName: s?.storeName || `Store #${storeId}`,
      locationName: s?.locationName || s?.storeName || `Store #${storeId}`,
      locationEmail: email,
    };
  }

  /**
   * A counter device proves it was activated with the location's email and password by sending this token with every
   * PIN. It is signed with its own secret, so it can never be used as a user's sign-in token.
   */
  private locationSecret(): string {
    return `${jwtSecret(this.config)}:location`;
  }

  private signLocationToken(storeId: number): string {
    return this.jwtService.sign(
      { typ: 'location', storeId, device: randomUUID() },
      { secret: this.locationSecret(), expiresIn: LOCATION_TOKEN_TTL },
    );
  }

  /** The store a counter was activated for, and an id for the device (counters activated before ids existed share one). */
  private readLocationToken(token: string): {
    storeId: number;
    device: string;
  } {
    try {
      const payload = this.jwtService.verify<{
        typ?: string;
        storeId?: number;
        device?: string;
      }>(token, {
        secret: this.locationSecret(),
      });
      if (
        payload.typ === 'location' &&
        typeof payload.storeId === 'number' &&
        payload.storeId > 0
      ) {
        return {
          storeId: payload.storeId,
          device:
            typeof payload.device === 'string' ? payload.device : 'unnamed',
        };
      }
    } catch {
      // Falls through to the same answer as a malformed token.
    }
    throw new UnauthorizedException(
      'This counter is not activated. Sign in with the location email and password.',
    );
  }

  /**
   * Unlocks an activated counter with a staff member's PIN. The store comes only from the location token. Tries are
   * counted per device and per store, and a correct PIN gives back only its own try: otherwise a cashier could enter
   * their own PIN between guesses of the owner's.
   */
  async loginStaffByPasscode(dto: PasscodeLoginDto) {
    const { storeId, device } = this.readLocationToken(dto.locationToken);
    const deviceKey = `pin:${storeId}:${device}`;
    const storeKey = `pin:${storeId}`;
    await this.throttle.takeAttempt(
      deviceKey,
      DEVICE_PIN_LIMIT,
      'Too many wrong PINs on this counter.',
    );
    await this.throttle.takeAttempt(
      storeKey,
      STORE_PIN_LIMIT,
      'Too many wrong PINs on this store.',
    );

    await this.assertStoreActive(storeId);

    const candidates = await this.prisma.user.findMany({
      where: {
        storeId: BigInt(storeId),
        active: true,
        role: { in: [...STAFF_ROLES] },
        passcodeHash: { not: null },
      },
      include: {
        customRole: {
          select: { id: true, name: true, permissionsJson: true, active: true },
        },
      },
    });

    for (const user of candidates) {
      if (
        user.passcodeHash &&
        (await bcrypt.compare(dto.passcode.trim(), user.passcodeHash))
      ) {
        await this.throttle.releaseAttempt(deviceKey, DEVICE_PIN_LIMIT);
        await this.throttle.releaseAttempt(storeKey, STORE_PIN_LIMIT);
        return this.buildStaffResponse(user, storeId, 'counter');
      }
    }

    await this.logAuthAudit(
      storeId,
      'PASSCODE_LOGIN_FAILED',
      'counter',
      undefined,
      'STAFF',
    );
    throw new UnauthorizedException('Wrong PIN');
  }

  /**
   * For an owner or manager who has no PIN yet: email and password at an activated counter. Only accounts of the
   * store named in the location token are accepted (for store 1 that includes the Super Admin's account), and the
   * token it returns is a counter token, never a platform one.
   */
  async loginCounterOwner(dto: CounterOwnerLoginDto) {
    const { storeId } = this.readLocationToken(dto.locationToken);
    const emailKey = this.emailKey(dto.email);
    const user = await this.withPasswordLimit(
      this.staffKey(emailKey),
      () =>
        this.verifyCredentials(dto.email, dto.password, {
          roles: [Role.ADMIN, Role.MANAGER],
          storeHint: storeId,
          strict: true,
        }),
      () => this.logAuthAudit(storeId, 'COUNTER_OWNER_LOGIN_FAILED', emailKey),
    );
    await this.assertStoreActive(storeId);
    await this.logAuthAudit(
      storeId,
      'COUNTER_OWNER_LOGIN_SUCCESS',
      emailKey,
      Number(user.id),
      user.role,
    );
    return this.buildStaffResponse(user, storeId, 'counter');
  }

  /**
   * A customer may only join a store that exists, is open for business and sells online. Signing in to an account they
   * already have is always allowed, so they can still see past orders.
   */
  private async assertCanJoin(storeId: number): Promise<void> {
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: { featureFlagsJson: true },
    });
    if (!store && storeId > DEFAULT_STORE_ID)
      throw new BadRequestException(`Unknown store ${storeId}`);
    await this.assertStoreActive(storeId);
    if (store && !sellsOnline(store))
      throw new ForbiddenException('This store does not sell online');
  }

  private async assertStoreActive(storeId: number): Promise<void> {
    if (storeId <= DEFAULT_STORE_ID) return;
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: { rentStatus: true, planExpiresAt: true },
    });
    if (!isStoreOpen(storeId, store)) {
      throw new UnauthorizedException(
        'Store subscription expired or suspended. Contact Super Admin.',
      );
    }
  }

  private buildStaffResponse(
    user: {
      id: bigint;
      name: string;
      email: string | null;
      role: string;
      tokenVersion: number;
      customRoleId?: bigint | null;
      customRole?: {
        id: bigint;
        name: string;
        permissionsJson: string;
        active: boolean;
      } | null;
    },
    storeId: number,
    scope: TokenScope,
  ) {
    const accessToken = this.signToken(user, storeId, scope);
    const customRolePermissions = parseCustomRole(user.customRole);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      storeId,
      customRoleId: user.customRoleId ? Number(user.customRoleId) : null,
      customRoleName: user.customRole?.name ?? null,
      customRolePermissions,
      message: 'Login successful',
      accessToken,
    };
  }

  /**
   * Finds the account that these credentials belong to.
   *
   * The same email can exist in several stores, so more than one account may share it. `strict` limits the
   * search to `storeHint` (customers can only sign in to the store they are browsing). Without it, accounts of the
   * hinted store are tried first and then the others (staff sign in from a shared admin page). `roles` limits the
   * search to accounts allowed to use that kind of login. The first active account whose password matches wins.
   */
  private async verifyCredentials(
    rawEmail: string,
    rawPassword: string,
    scope: {
      readonly storeHint?: number;
      readonly strict?: boolean;
      readonly roles?: readonly Role[];
    } = {},
  ) {
    const email = rawEmail.trim();
    const { storeHint, strict = false, roles } = scope;
    const candidates = await this.prisma.user.findMany({
      where: {
        email,
        ...(strict && storeHint !== undefined
          ? { storeId: BigInt(storeHint) }
          : {}),
        ...(roles ? { role: { in: [...roles] } } : {}),
      },
      include: {
        cart: true,
        customRole: {
          select: { id: true, name: true, permissionsJson: true, active: true },
        },
      },
      orderBy: { id: 'asc' },
      take: 20,
    });
    const hinted = (u: { storeId: bigint }) =>
      storeHint !== undefined && Number(u.storeId) === storeHint ? 0 : 1;
    const ordered = [...candidates].sort((a, b) => hinted(a) - hinted(b));

    for (const user of ordered) {
      if (
        user.active &&
        user.password &&
        (await bcrypt.compare(rawPassword, user.password))
      )
        return user;
    }
    throw new UnauthorizedException('Invalid credentials');
  }

  /** `tv` is the account's token version: raising it (a password change) makes every earlier token invalid. */
  private signToken(
    user: {
      readonly id: bigint;
      readonly email: string | null;
      readonly role: string;
      readonly tokenVersion: number;
    },
    storeId: number,
    scope: TokenScope,
  ): string {
    if (!isRole(user.role))
      throw new UnauthorizedException('This account has no valid role');
    return this.jwtService.sign({
      sub: Number(user.id),
      email: user.email ?? '',
      role: user.role,
      storeId,
      scope,
      tv: user.tokenVersion,
    });
  }
}

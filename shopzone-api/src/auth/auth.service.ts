import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { DEFAULT_STORE_ID } from '../common/store-context';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    // Logging in, registering and the admin seed happen before a store is set, so they use the platform client
    // and always name the store explicitly.
    private readonly prisma: PlatformPrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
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
        where: { storeId_email: { storeId: BigInt(DEFAULT_STORE_ID), email: adminEmail } },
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
      } else if (existing.role !== Role.ADMIN) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { role: Role.ADMIN },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Skipping admin seed (DB unavailable at startup): ${msg}`);
    }
  }

  /** Creates a customer account in `storeId`. The same email can have a separate account in every store. */
  async register(dto: RegisterDto, storeId = DEFAULT_STORE_ID) {
    await this.assertStoreOpen(storeId);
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

    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role, storeId);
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

  /** Customer login: only an account of this store (`storeId`, default the first store) can sign in. */
  async login(dto: LoginDto, storeId = DEFAULT_STORE_ID) {
    const user = await this.verifyCredentials(dto.email, dto.password, { storeHint: storeId, strict: true });
    let cart = user.cart[0];
    if (!cart) {
      cart = await this.prisma.cart.create({ data: { userId: user.id } });
    }

    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role, Number(user.storeId));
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
    const user = await this.verifyCredentials(dto.email, dto.password, {
      roles: [Role.ADMIN],
      storeHint: DEFAULT_STORE_ID,
      strict: true,
    });
    const storeId = Number(user.storeId ?? 1);
    if (user.role !== Role.ADMIN || storeId !== 1) {
      throw new UnauthorizedException('Super Admin credentials required');
    }
    return this.buildStaffResponse(user, storeId);
  }

  async loginAdmin(dto: LoginDto, storeHint?: number) {
    const user = await this.verifyCredentials(dto.email, dto.password, { roles: [Role.ADMIN, Role.MANAGER], storeHint });
    if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
      throw new UnauthorizedException('Invalid store admin / manager credentials');
    }
    const storeId = Number(user.storeId ?? 1);
    await this.assertStoreActive(storeId);
    return this.buildStaffResponse(user, storeId);
  }

  async loginStaff(dto: LoginDto, storeHint?: number) {
    const user = await this.verifyCredentials(dto.email, dto.password, {
      roles: [Role.CASHIER, Role.WAREHOUSE, Role.MANAGER, Role.ADMIN],
      storeHint,
    });
    const staffRoles: string[] = [Role.CASHIER, Role.WAREHOUSE, Role.MANAGER, Role.ADMIN];
    if (!staffRoles.includes(user.role)) {
      throw new UnauthorizedException('Invalid staff credentials');
    }
    const storeId = Number(user.storeId ?? 1);
    await this.assertStoreActive(storeId);
    return this.buildStaffResponse(user, storeId);
  }

  /** A customer may only join or sign in to a store that exists and whose rent is up to date. */
  private async assertStoreOpen(storeId: number): Promise<void> {
    if (storeId > DEFAULT_STORE_ID) {
      const exists = await this.prisma.storeSettings.findUnique({ where: { id: BigInt(storeId) }, select: { id: true } });
      if (!exists) throw new BadRequestException(`Unknown store ${storeId}`);
    }
    await this.assertStoreActive(storeId);
  }

  private async assertStoreActive(storeId: number): Promise<void> {
    if (storeId <= 1) return;
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: { rentStatus: true, planExpiresAt: true },
    });
    if (store) {
      const expired = store.planExpiresAt ? new Date() > store.planExpiresAt : false;
      if (store.rentStatus === 'SUSPENDED' || store.rentStatus === 'EXPIRED' || expired) {
        throw new UnauthorizedException('Store subscription expired or suspended. Contact Super Admin.');
      }
    }
  }

  private buildStaffResponse(
    user: {
      id: bigint;
      name: string;
      email: string | null;
      role: string;
      customRoleId?: bigint | null;
      customRole?: { id: bigint; name: string; permissionsJson: string } | null;
    },
    storeId: number,
  ) {
    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role, storeId);
    let customRolePermissions: Record<string, boolean> | null = null;
    if (user.customRole?.permissionsJson) {
      try {
        customRolePermissions = JSON.parse(user.customRole.permissionsJson);
      } catch {
        customRolePermissions = null;
      }
    }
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
    scope: { readonly storeHint?: number; readonly strict?: boolean; readonly roles?: readonly Role[] } = {},
  ) {
    const email = rawEmail.trim();
    const { storeHint, strict = false, roles } = scope;
    const candidates = await this.prisma.user.findMany({
      where: {
        email,
        ...(strict && storeHint !== undefined ? { storeId: BigInt(storeHint) } : {}),
        ...(roles ? { role: { in: [...roles] } } : {}),
      },
      include: {
        cart: true,
        customRole: { select: { id: true, name: true, permissionsJson: true } },
      },
      orderBy: { id: 'asc' },
      take: 20,
    });
    const hinted = (u: { storeId: bigint }) => (storeHint !== undefined && Number(u.storeId) === storeHint ? 0 : 1);
    const ordered = [...candidates].sort((a, b) => hinted(a) - hinted(b));

    for (const user of ordered) {
      if (user.active && user.password && (await bcrypt.compare(rawPassword, user.password))) return user;
    }
    throw new UnauthorizedException('Invalid credentials');
  }

  private signToken(userId: number, email: string, role: Role, storeId = 1): string {
    return this.jwtService.sign({ sub: userId, email, role, storeId });
  }
}

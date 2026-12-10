import {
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
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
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
      const existing = await this.prisma.user.findUnique({ where: { email: adminEmail } });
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

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException(`User already exists with email ${email}`);
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        password: hashedPassword,
        role: Role.CUSTOMER,
        cart: { create: {} },
      },
      include: { cart: true },
    });

    const storeId = Number(user.storeId ?? 1);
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

  async login(dto: LoginDto) {
    const user = await this.verifyCredentials(dto.email, dto.password);
    let cart = user.cart[0];
    if (!cart) {
      cart = await this.prisma.cart.create({ data: { userId: user.id } });
    }

    const storeId = Number(user.storeId ?? 1);
    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role, storeId);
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
    const user = await this.verifyCredentials(dto.email, dto.password);
    const storeId = Number(user.storeId ?? 1);
    if (user.role !== Role.ADMIN || storeId !== 1) {
      throw new UnauthorizedException('Super Admin credentials required');
    }
    return this.buildStaffResponse(user, storeId);
  }

  async loginAdmin(dto: LoginDto) {
    const user = await this.verifyCredentials(dto.email, dto.password);
    if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
      throw new UnauthorizedException('Invalid store admin / manager credentials');
    }
    const storeId = Number(user.storeId ?? 1);
    await this.assertStoreActive(storeId);
    return this.buildStaffResponse(user, storeId);
  }

  async loginStaff(dto: LoginDto) {
    const user = await this.verifyCredentials(dto.email, dto.password);
    const staffRoles: string[] = [Role.CASHIER, Role.WAREHOUSE, Role.MANAGER, Role.ADMIN];
    if (!staffRoles.includes(user.role)) {
      throw new UnauthorizedException('Invalid staff credentials');
    }
    const storeId = Number(user.storeId ?? 1);
    await this.assertStoreActive(storeId);
    return this.buildStaffResponse(user, storeId);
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

  private async verifyCredentials(rawEmail: string, rawPassword: string) {
    const email = rawEmail.trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        cart: true,
        customRole: { select: { id: true, name: true, permissionsJson: true } },
      },
    });

    if (!user || !user.active || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const matches = await bcrypt.compare(rawPassword, user.password);
    if (!matches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return user;
  }

  private signToken(userId: number, email: string, role: Role, storeId = 1): string {
    return this.jwtService.sign({ sub: userId, email, role, storeId });
  }
}

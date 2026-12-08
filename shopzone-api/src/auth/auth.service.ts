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

    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role);
    return {
      message: 'Registered Successfully',
      accessToken,
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      cartId: user.cart[0]?.id,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.verifyCredentials(dto.email, dto.password);
    let cart = user.cart[0];
    if (!cart) {
      cart = await this.prisma.cart.create({ data: { userId: user.id } });
    }

    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role);
    return {
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      cartId: cart.id,
      message: 'Login successful',
      accessToken,
    };
  }

  async loginAdmin(dto: LoginDto) {
    const user = await this.verifyCredentials(dto.email, dto.password);
    if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
      throw new UnauthorizedException('Invalid admin credentials');
    }

    const accessToken = this.signToken(Number(user.id), user.email ?? '', user.role as Role);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      message: 'Login successful',
      accessToken,
    };
  }

  private async verifyCredentials(rawEmail: string, rawPassword: string) {
    const email = rawEmail.trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { cart: true },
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

  private signToken(userId: number, email: string, role: Role): string {
    return this.jwtService.sign({ sub: userId, email, role });
  }
}

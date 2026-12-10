import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';

export interface JwtPayload {
  sub: number;
  email: string;
  role: Role;
  storeId?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    // The signed-in user is loaded before any store is known (the token names it), so this uses the platform client.
    private readonly prisma: PlatformPrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'shopzone-dev-jwt-secret-change-in-production-2026'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        active: true,
        storeId: true,
        customRoleId: true,
        customRole: { select: { id: true, name: true, permissionsJson: true } },
      },
    });
    if (!user || !user.active) {
      throw new UnauthorizedException('User account is inactive or no longer exists');
    }
    const storeId = Number(user.storeId ?? 1);
    if (storeId > 1 && user.role !== Role.CUSTOMER && user.role !== Role.B2B_BUYER) {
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
    let customRolePermissions: AuthUser['customRolePermissions'] = null;
    if (user.customRole?.permissionsJson) {
      try {
        customRolePermissions = JSON.parse(user.customRole.permissionsJson);
      } catch {
        customRolePermissions = null;
      }
    }
    return {
      id: Number(user.id),
      email: user.email ?? '',
      name: user.name,
      role: user.role as Role,
      storeId,
      homeStoreId: storeId,
      customRoleId: user.customRoleId ? Number(user.customRoleId) : null,
      customRoleName: user.customRole?.name ?? null,
      customRolePermissions,
    };
  }
}

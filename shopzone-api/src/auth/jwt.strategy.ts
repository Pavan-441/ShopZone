import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { jwtSecret } from '../common/security/jwt-secret';
import { isRole, type TokenScope } from '../common/store-scope';
import { isStoreOpen } from '../common/store-status';
import { parseCustomRole } from '../settings/module-flags';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';

export interface JwtPayload {
  sub: number;
  email: string;
  role: Role;
  storeId?: number;
  scope?: TokenScope;
  /** The account's token version when this was issued; missing on older tokens, which count as version 0. */
  tv?: number;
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
      secretOrKey: jwtSecret(config),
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
        tokenVersion: true,
        customRoleId: true,
        customRole: { select: { id: true, name: true, permissionsJson: true } },
      },
    });
    if (!user || !user.active || !isRole(user.role)) {
      throw new UnauthorizedException('User account is inactive or no longer exists');
    }
    if ((payload.tv ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException('Your password was changed. Please sign in again.');
    }
    const storeId = Number(user.storeId ?? 1);
    if (storeId > 1 && user.role !== Role.CUSTOMER && user.role !== Role.B2B_BUYER) {
      const store = await this.prisma.storeSettings.findUnique({
        where: { id: BigInt(storeId) },
        select: { rentStatus: true, planExpiresAt: true },
      });
      if (!isStoreOpen(storeId, store)) {
        throw new UnauthorizedException('Store subscription expired or suspended. Contact Super Admin.');
      }
    }
    return {
      id: Number(user.id),
      email: user.email ?? '',
      name: user.name,
      role: user.role,
      // Tokens from before scopes existed have none, so they carry no platform rights.
      scope: payload.scope,
      storeId,
      homeStoreId: storeId,
      customRoleId: user.customRoleId ? Number(user.customRoleId) : null,
      customRoleName: user.customRole?.name ?? null,
      customRolePermissions: parseCustomRole(user.customRole?.permissionsJson),
    };
  }
}

import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthRateLimitGuard } from '../common/security/auth-rate-limit.guard';
import { jwtSecret, lifetimeSeconds } from '../common/security/jwt-secret';
import { AuthController } from './auth.controller';
import { AuthThrottleService } from './auth-throttle.service';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: jwtSecret(config),
        signOptions: {
          expiresIn: lifetimeSeconds(config.get<string>('JWT_EXPIRES_IN', '7d')),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthThrottleService, AuthRateLimitGuard, JwtStrategy, RolesGuard],
  exports: [AuthService, JwtModule, RolesGuard],
})
export class AuthModule {}

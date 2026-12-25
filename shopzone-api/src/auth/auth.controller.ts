import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthRateLimitGuard } from '../common/security/auth-rate-limit.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DEFAULT_STORE_ID } from '../common/store-context';
import { parseStoreHeader } from '../common/store-scope';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import {
  CounterOwnerLoginDto,
  ForgotAdminPasswordDto,
  LoginDto,
  PasscodeLoginDto,
  RegisterDto,
  ResetAdminPasswordDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post(['auth/register', 'register'])
  @UseGuards(AuthRateLimitGuard)
  register(@Body() dto: RegisterDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.register(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/login', 'login'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.login(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/super-admin/login'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginSuperAdmin(@Body() dto: LoginDto) {
    return this.authService.loginSuperAdmin(dto);
  }

  @Post(['auth/admin/login', 'admin'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginAdmin(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.loginAdmin(dto, parseStoreHeader(storeHeader));
  }

  @Get('auth/stores')
  listStores() {
    return this.authService.listActiveStores();
  }

  @Post(['auth/location/login'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginLocation(@Body() dto: LoginDto) {
    return this.authService.loginLocation(dto);
  }

  @Post(['auth/admin/forgot-password'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  forgotAdminPassword(@Body() dto: ForgotAdminPasswordDto) {
    return this.authService.forgotAdminPassword(dto);
  }

  @Post(['auth/admin/reset-password'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  resetAdminPassword(@Body() dto: ResetAdminPasswordDto) {
    return this.authService.resetAdminPassword(dto);
  }

  @Post(['auth/forgot-password'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  forgotCustomerPassword(
    @Body() dto: ForgotAdminPasswordDto,
    @Headers('x-store-id') storeHeader?: string,
  ) {
    return this.authService.forgotCustomerPassword(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/reset-password'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  resetCustomerPassword(
    @Body() dto: ResetAdminPasswordDto,
    @Headers('x-store-id') storeHeader?: string,
  ) {
    return this.authService.resetCustomerPassword(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/staff/login'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginStaff(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.loginStaff(dto, parseStoreHeader(storeHeader));
  }

  @Post(['auth/counter/owner-login'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginCounterOwner(@Body() dto: CounterOwnerLoginDto) {
    return this.authService.loginCounterOwner(dto);
  }

  @Post(['auth/staff/passcode'])
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  loginStaffByPasscode(@Body() dto: PasscodeLoginDto) {
    return this.authService.loginStaffByPasscode(dto);
  }

  @Get('auth/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}

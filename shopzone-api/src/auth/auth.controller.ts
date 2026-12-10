import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DEFAULT_STORE_ID } from '../common/store-context';
import { parseStoreHeader } from '../common/store-scope';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post(['auth/register', 'register'])
  register(@Body() dto: RegisterDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.register(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/login', 'login'])
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.login(dto, parseStoreHeader(storeHeader) ?? DEFAULT_STORE_ID);
  }

  @Post(['auth/super-admin/login'])
  @HttpCode(HttpStatus.OK)
  loginSuperAdmin(@Body() dto: LoginDto) {
    return this.authService.loginSuperAdmin(dto);
  }

  @Post(['auth/admin/login', 'admin'])
  @HttpCode(HttpStatus.OK)
  loginAdmin(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.loginAdmin(dto, parseStoreHeader(storeHeader));
  }

  @Post(['auth/staff/login'])
  @HttpCode(HttpStatus.OK)
  loginStaff(@Body() dto: LoginDto, @Headers('x-store-id') storeHeader?: string) {
    return this.authService.loginStaff(dto, parseStoreHeader(storeHeader));
  }

  @Get('auth/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { CouponDto, SchemeRuleDto, ValidateCouponDto } from './dto/promos.dto';
import { PromosService } from './promos.service';

@Controller()
export class PromosController {
  constructor(private readonly promosService: PromosService) {}

  @Post('coupons/validate')
  @HttpCode(HttpStatus.OK)
  validateCoupon(@Body() dto: ValidateCouponDto) {
    return this.promosService.validateCoupon(dto);
  }

  @Get('coupons')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  listCoupons(@CurrentUser() caller: AuthUser) {
    return this.promosService.listCoupons(caller.storeId ?? 1);
  }

  @Post('coupons')
  @RequireOperation('coupon.create')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  createCoupon(@Body() dto: CouponDto, @CurrentUser() caller: AuthUser) {
    return this.promosService.createCoupon(dto, caller.storeId ?? 1);
  }

  @Put('coupons/:id')
  @RequireOperation('coupon.create')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  updateCoupon(@Param('id', ParseIntPipe) id: number, @Body() dto: CouponDto, @CurrentUser() caller: AuthUser) {
    return this.promosService.updateCoupon(id, dto, caller.storeId ?? 1);
  }

  @Delete('coupons/:id')
  @RequireOperation('coupon.delete')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  deleteCoupon(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.promosService.deleteCoupon(id, caller.storeId ?? 1);
  }

  @Get('schemes')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  listSchemes(@CurrentUser() caller: AuthUser) {
    return this.promosService.listSchemes(caller.storeId ?? 1);
  }

  @Post('schemes')
  @RequireOperation('scheme.create')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  createScheme(@Body() dto: SchemeRuleDto, @CurrentUser() caller: AuthUser) {
    return this.promosService.createScheme(dto, caller.storeId ?? 1);
  }

  @Delete('schemes/:id')
  @RequireOperation('scheme.delete')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('promos')
  deleteScheme(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.promosService.deleteScheme(id, caller.storeId ?? 1);
  }
}

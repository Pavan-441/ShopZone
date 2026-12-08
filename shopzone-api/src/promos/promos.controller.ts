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
import { RolesGuard } from '../auth/roles.guard';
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  listCoupons() {
    return this.promosService.listCoupons();
  }

  @Post('coupons')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  createCoupon(@Body() dto: CouponDto) {
    return this.promosService.createCoupon(dto);
  }

  @Put('coupons/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  updateCoupon(@Param('id', ParseIntPipe) id: number, @Body() dto: CouponDto) {
    return this.promosService.updateCoupon(id, dto);
  }

  @Delete('coupons/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  deleteCoupon(@Param('id', ParseIntPipe) id: number) {
    return this.promosService.deleteCoupon(id);
  }

  @Get('schemes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  listSchemes() {
    return this.promosService.listSchemes();
  }

  @Post('schemes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  createScheme(@Body() dto: SchemeRuleDto) {
    return this.promosService.createScheme(dto);
  }

  @Delete('schemes/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  deleteScheme(@Param('id', ParseIntPipe) id: number) {
    return this.promosService.deleteScheme(id);
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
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
import { CreateReturnDto, ReviewReturnDto } from './dto/returns.dto';
import { ReturnsService } from './returns.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Post('orders/:id/returns')
  createForOrder(
    @Param('id', ParseIntPipe) orderId: number,
    @Body() dto: CreateReturnDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.returnsService.createForOrder(orderId, caller, dto);
  }

  @Get('returns/my')
  getMyReturns(@CurrentUser() caller: AuthUser) {
    return this.returnsService.findMy(caller.id);
  }

  @Get('returns')
  @UseGuards(ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('returns')
  getAllReturns(@CurrentUser() caller: AuthUser, @Query('status') status?: string) {
    return this.returnsService.findAll(status, caller.storeId ?? 1);
  }

  @Put('returns/:id/review')
  @RequireOperation('returnRequest.authorize')
  @UseGuards(ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('returns')
  reviewReturn(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReviewReturnDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.returnsService.review(id, caller.id, dto);
  }
}

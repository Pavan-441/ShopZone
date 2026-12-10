import {
  Body,
  Controller,
  Delete,
  Get,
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
import { RequireModule } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { ProductDto } from './dto/product.dto';
import { ProductsService } from './products.service';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll() {
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    return this.productsService.findAll(storeId);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  create(@Body() dto: ProductDto, @CurrentUser() caller: AuthUser) {
    return this.productsService.create(dto, caller.storeId ?? 1);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProductDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.productsService.update(id, dto, caller);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.productsService.remove(id, caller);
  }
}

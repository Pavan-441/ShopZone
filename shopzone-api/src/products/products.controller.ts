import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import {
  CurrentUser,
  ViewerRole,
} from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { ProductImageUploadDto } from './dto/product-image.dto';
import {
  ProductDto,
  ProductEnabledDto,
  ProductOnlineDto,
} from './dto/product.dto';
import { ProductImagesService } from './product-images.service';
import { priceViewer, productFor, scopeFor } from './product-view';
import { ProductsService } from './products.service';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productImages: ProductImagesService,
  ) {}

  @Get()
  async findAll(
    @ViewerRole() role?: Role,
    @Query('channel') channel?: string,
    @Query('include') include?: string,
  ) {
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    const viewer = priceViewer(role);
    const products = await this.productsService.findAll(
      storeId,
      scopeFor(viewer, { channel, include }),
    );
    return products.map((p) => productFor(p, viewer));
  }

  /**
   * Public: a product picture. Served from the database with a year of caching, because the `?v=` in the product's
   * `imageUrl` changes with every upload. `nosniff` and a locked-down CSP keep the bytes from ever being run as a page.
   */
  @Get(':id/image')
  async image(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const image = await this.productImages.read(id);
    res.set({
      'Content-Type': image.mimeType,
      'Content-Length': String(image.data.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    });
    return new StreamableFile(image.data);
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @ViewerRole() role?: Role,
    @Query('channel') channel?: string,
  ) {
    const viewer = priceViewer(role);
    // Staff can open a switched-off product by its id, for example to switch it on again.
    const product = await this.productsService.findOne(
      id,
      scopeFor(viewer, { channel, include: 'switched-off' }),
    );
    return productFor(product, viewer);
  }

  @Post()
  @RequireOperation('product.create')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  create(@Body() dto: ProductDto, @CurrentUser() caller: AuthUser) {
    return this.productsService.create(dto, caller.storeId ?? 1);
  }

  @Put(':id')
  @RequireOperation('product.update')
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

  /** Switch a product off (or on again) instead of deleting it: off, it is in no list to sell or order from. */
  @Put(':id/enabled')
  @RequireOperation('product.update')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  setEnabled(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProductEnabledDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.productsService.setSwitch(id, 'enabled', dto.enabled, caller);
  }

  /** Show or hide the product in the online storefront. Counter sales and stock are not affected. */
  @Put(':id/online')
  @RequireOperation('product.update')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  setOnline(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProductOnlineDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.productsService.setSwitch(
      id,
      'showOnline',
      dto.showOnline,
      caller,
    );
  }

  /** Upload (or replace) the product's picture: JPEG, PNG or WebP, at most 100 KB. */
  @Put(':id/image')
  @RequireOperation('productPicture.update')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  uploadImage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProductImageUploadDto,
  ) {
    return this.productImages.upload(id, dto.dataBase64);
  }

  @Delete(':id/image')
  @RequireOperation('productPicture.delete')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  removeImage(@Param('id', ParseIntPipe) id: number) {
    return this.productImages.remove(id);
  }

  @Delete(':id')
  @RequireOperation('product.delete')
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

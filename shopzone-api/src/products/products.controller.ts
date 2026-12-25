import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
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
import { RequireModule } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { ProductImageUploadDto } from './dto/product-image.dto';
import { ProductDto } from './dto/product.dto';
import { ProductImagesService } from './product-images.service';
import { priceViewer, productFor } from './product-view';
import { ProductsService } from './products.service';
import { DEFAULT_STORE_ID, currentStoreId } from '../common/store-context';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productImages: ProductImagesService,
  ) {}

  @Get()
  async findAll(@ViewerRole() role?: Role) {
    const storeId = currentStoreId() ?? DEFAULT_STORE_ID;
    const products = await this.productsService.findAll(storeId);
    return products.map((p) => productFor(p, priceViewer(role)));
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
  ) {
    return productFor(await this.productsService.findOne(id), priceViewer(role));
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

  /** Upload (or replace) the product's picture: JPEG, PNG or WebP, at most 100 KB. */
  @Put(':id/image')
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
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('products')
  removeImage(@Param('id', ParseIntPipe) id: number) {
    return this.productImages.remove(id);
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

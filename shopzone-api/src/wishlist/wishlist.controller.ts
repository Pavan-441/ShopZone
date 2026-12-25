import { Controller, Delete, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { WishlistService } from './wishlist.service';

@Controller('wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  getWishlist(@CurrentUser() caller: AuthUser) {
    return this.wishlistService.getWishlist(caller.id, caller.role);
  }

  @Post(':productId')
  addProduct(
    @CurrentUser() caller: AuthUser,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.wishlistService.addProduct(caller.id, productId);
  }

  @Delete(':productId')
  removeProduct(
    @CurrentUser() caller: AuthUser,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.wishlistService.removeProduct(caller.id, productId);
  }
}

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
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { CartService } from './cart.service';
import { CartItemDto, CartItemUpdateDto } from './dto/cart.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get('cartitems/user/:userId')
  getByUser(@Param('userId', ParseIntPipe) userId: number, @CurrentUser() caller: AuthUser) {
    return this.cartService.getByUserId(userId, caller);
  }

  @Post('cartitems')
  addItem(@Body() dto: CartItemDto, @CurrentUser() caller: AuthUser) {
    return this.cartService.addItem(dto, caller);
  }

  @Put('cartitem/:id')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CartItemUpdateDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.cartService.updateItem(id, dto.quantity, caller);
  }

  @Delete('cartitem/:id')
  removeItem(@Param('id', ParseIntPipe) id: number, @CurrentUser() caller: AuthUser) {
    return this.cartService.removeItem(id, caller);
  }
}

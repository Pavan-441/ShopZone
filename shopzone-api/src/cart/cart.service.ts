import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  isSoldOnline,
  notSoldOnline,
  priceViewer,
  productFor,
  productsIn,
} from '../products/product-view';
import { CartItemDto } from './dto/cart.dto';

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async getByUserId(userId: number, caller: AuthUser) {
    this.assertOwnerOrAdmin(userId, caller);
    const cart = await this.prisma.cart.findFirst({
      where: { userId },
      include: {
        cartItems: {
          include: { products: true },
          orderBy: { id: 'asc' },
        },
      },
    });
    return (cart?.cartItems ?? []).map((item) => this.shown(item, caller));
  }

  async addItem(dto: CartItemDto, caller: AuthUser) {
    this.assertOwnerOrAdmin(dto.userId, caller);

    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException(`User not found with id: ${dto.userId}`);

    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, ...productsIn('online') },
    });
    if (!product) throw new NotFoundException(`Product not found with id: ${dto.productId}`);

    let cart = await this.prisma.cart.findFirst({ where: { userId: dto.userId } });
    if (!cart) {
      cart = await this.prisma.cart.create({ data: { userId: dto.userId } });
    }

    const existing = await this.prisma.cartItem.findFirst({
      where: { cartId: cart.id, productId: dto.productId },
    });

    const available = await this.inventory.getAvailableStock(dto.productId);
    const desiredQty = (existing?.quantity ?? 0) + dto.quantity;
    if (available === 0) {
      throw new ConflictException(`${product.name} is currently out of stock`);
    }
    if (desiredQty > available) {
      throw new ConflictException(`Only ${available} unit(s) of ${product.name} available`);
    }

    if (existing) {
      const updated = await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: existing.quantity + dto.quantity },
        include: { products: true },
      });
      return { message: 'Quantity updated successfully', item: this.shown(updated, caller) };
    }

    const created = await this.prisma.cartItem.create({
      data: {
        cartId: cart.id,
        productId: dto.productId,
        quantity: dto.quantity,
      },
      include: { products: true },
    });
    return { message: 'Product added to cart successfully', item: this.shown(created, caller) };
  }

  async updateItem(id: number, quantity: number, caller: AuthUser) {
    const item = await this.prisma.cartItem.findUnique({
      where: { id },
      include: {
        cart: true,
        products: {
          select: { name: true, active: true, enabled: true, showOnline: true },
        },
      },
    });
    if (!item || !item.cart || item.cart.userId == null) {
      throw new NotFoundException(`CartItem not found with id: ${id}`);
    }
    this.assertOwnerOrAdmin(Number(item.cart.userId), caller);

    if (item.products && !isSoldOnline(item.products)) {
      throw new ConflictException(
        notSoldOnline([item.products.name ?? 'This product']),
      );
    }
    if (item.productId != null) {
      const available = await this.inventory.getAvailableStock(Number(item.productId));
      if (quantity > available) {
        throw new ConflictException(`Only ${available} unit(s) available in stock`);
      }
    }

    const updated = await this.prisma.cartItem.update({
      where: { id },
      data: { quantity },
      include: { products: true },
    });
    return { message: 'CartItem quantity updated successfully', item: this.shown(updated, caller) };
  }

  async removeItem(id: number, caller: AuthUser) {
    const item = await this.prisma.cartItem.findUnique({
      where: { id },
      include: { cart: true },
    });
    if (!item || !item.cart || item.cart.userId == null) {
      throw new NotFoundException(`CartItem not found with id: ${id}`);
    }
    this.assertOwnerOrAdmin(Number(item.cart.userId), caller);

    await this.prisma.cartItem.delete({ where: { id } });
    return { message: 'Deleted Successfully' };
  }

  /** A cart line with only the product details this caller may see. */
  private shown<T extends { products: Parameters<typeof productFor>[0] | null }>(item: T, caller: AuthUser) {
    return { ...item, products: item.products && productFor(item.products, priceViewer(caller.role)) };
  }

  private assertOwnerOrAdmin(targetUserId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== targetUserId) {
      throw new ForbiddenException('Access denied: You can only manage your own cart');
    }
  }
}

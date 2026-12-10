import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async getWishlist(userId: number) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId: BigInt(userId) },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.product).filter((p) => p && p.active);
  }

  async addProduct(userId: number, productId: number) {
    const product = await this.prisma.product.findFirst({
      where: { id: BigInt(productId), active: true },
    });
    if (!product) {
      throw new NotFoundException(`Product not found with ID ${productId}`);
    }

    await this.prisma.wishlistItem.upsert({
      where: {
        userId_productId: {
          userId: BigInt(userId),
          productId: BigInt(productId),
        },
      },
      create: {
        userId: BigInt(userId),
        productId: BigInt(productId),
      },
      update: {},
    });

    return { wishlisted: true, productId };
  }

  async removeProduct(userId: number, productId: number) {
    await this.prisma.wishlistItem.deleteMany({
      where: {
        userId: BigInt(userId),
        productId: BigInt(productId),
      },
    });
    return { wishlisted: false, productId };
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { isSoldOnline, priceViewer, productFor, productsIn } from '../products/product-view';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async getWishlist(userId: number, role: Role) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId: BigInt(userId) },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.product).filter((p) => p && isSoldOnline(p)).map((p) => productFor(p, priceViewer(role)));
  }

  async addProduct(userId: number, productId: number) {
    const product = await this.prisma.product.findFirst({
      where: { id: BigInt(productId), ...productsIn('online') },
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

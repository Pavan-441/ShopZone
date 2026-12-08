import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.product.findMany({
      where: { active: true },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findFirst({
      where: { id, active: true },
    });
    if (!product) throw new NotFoundException(`Product not found with ID ${id}`);
    return product;
  }

  create(dto: ProductDto) {
    return this.prisma.product.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() ?? '',
        category: dto.category?.trim() ?? '',
        active: true,
      },
    });
  }

  async update(id: number, dto: ProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() ?? existing.description,
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() ?? existing.imageUrl,
        category: dto.category?.trim() ?? existing.category,
      },
    });
  }

  /**
   * Soft-deletes a product so historical order_items keep their foreign key intact (closes BIZ-06).
   */
  async remove(id: number) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }

    await this.prisma.product.update({
      where: { id },
      data: { active: false },
    });
    return { message: 'Deleted Successfully' };
  }
}

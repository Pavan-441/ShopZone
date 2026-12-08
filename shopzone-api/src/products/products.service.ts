import { Injectable, NotFoundException } from '@nestjs/common';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async findAll() {
    const products = await this.prisma.product.findMany({
      where: { active: true },
      orderBy: { id: 'asc' },
    });
    const stockMap = await this.inventory.getAvailableStockMap(products.map((p) => p.id));
    return products.map((p) => ({
      ...p,
      availableStock: stockMap.get(Number(p.id)) ?? 0,
    }));
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findFirst({
      where: { id, active: true },
    });
    if (!product) throw new NotFoundException(`Product not found with ID ${id}`);
    const availableStock = await this.inventory.getAvailableStock(Number(product.id));
    return { ...product, availableStock };
  }

  async create(dto: ProductDto) {
    const product = await this.prisma.product.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() ?? '',
        category: dto.category?.trim() ?? '',
        sku: dto.sku?.trim() || null,
        barcode: dto.barcode?.trim() || null,
        unit: dto.unit?.trim() || 'PCS',
        packSize: dto.packSize ?? 1,
        hsnCode: dto.hsnCode?.trim() || null,
        gstRate: dto.gstRate ?? 0,
        taxInclusive: dto.taxInclusive ?? true,
        mrp: dto.mrp ?? dto.price,
        reorderLevel: dto.reorderLevel ?? 10,
        trackExpiry: dto.trackExpiry ?? false,
        active: true,
      },
    });

    const withSku = product.sku
      ? product
      : await this.prisma.product.update({
          where: { id: product.id },
          data: { sku: `SZ-${product.id}` },
        });

    const initialStock = dto.initialStock ?? 0;
    if (initialStock > 0) {
      await this.inventory.addBatch({
        productId: Number(withSku.id),
        batchNumber: 'OPENING',
        purchaseRate: Math.round(withSku.price * 0.75 * 100) / 100,
        mrp: withSku.mrp ?? withSku.price,
        sellingPrice: withSku.price,
        quantity: initialStock,
      });
    }

    return { ...withSku, availableStock: initialStock };
  }

  async update(id: number, dto: ProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() ?? existing.description,
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() ?? existing.imageUrl,
        category: dto.category?.trim() ?? existing.category,
        ...(dto.sku !== undefined ? { sku: dto.sku.trim() || null } : {}),
        ...(dto.barcode !== undefined ? { barcode: dto.barcode.trim() || null } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit.trim() || 'PCS' } : {}),
        ...(dto.packSize !== undefined ? { packSize: dto.packSize } : {}),
        ...(dto.mrp !== undefined ? { mrp: dto.mrp } : {}),
        ...(dto.reorderLevel !== undefined ? { reorderLevel: dto.reorderLevel } : {}),
        ...(dto.trackExpiry !== undefined ? { trackExpiry: dto.trackExpiry } : {}),
        ...(dto.hsnCode !== undefined ? { hsnCode: dto.hsnCode.trim() || null } : {}),
        ...(dto.gstRate !== undefined ? { gstRate: dto.gstRate } : {}),
        ...(dto.taxInclusive !== undefined ? { taxInclusive: dto.taxInclusive } : {}),
      },
    });

    const availableStock = await this.inventory.getAvailableStock(id);
    return { ...updated, availableStock };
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

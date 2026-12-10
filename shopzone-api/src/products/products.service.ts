import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async findAll(storeId = 1) {
    const products = await this.prisma.product.findMany({
      where: { active: true, storeId: BigInt(storeId) },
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

  async create(dto: ProductDto, storeId = 1) {
    const product = await this.prisma.product.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() ?? '',
        category: dto.category?.trim() ?? '',
        sku: dto.sku?.trim() || null,
        barcode: dto.barcode?.trim() || null,
        unit: dto.unit?.trim() || 'PCS',
        secondaryUnit: dto.secondaryUnit?.trim() || null,
        conversionFactor: dto.conversionFactor ?? 1,
        packSize: dto.packSize ?? 1,
        hsnCode: dto.hsnCode?.trim() || null,
        gstRate: dto.gstRate ?? 0,
        taxInclusive: dto.taxInclusive ?? true,
        mrp: dto.mrp ?? dto.price,
        wholesalePrice: dto.wholesalePrice ?? null,
        minB2bQty: dto.minB2bQty ?? 1,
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

  async update(id: number, dto: ProductDto, actor?: AuthUser) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }
    if (actor && Number(existing.storeId ?? 1) !== (actor.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: product belongs to another store');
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
        ...(dto.secondaryUnit !== undefined ? { secondaryUnit: dto.secondaryUnit.trim() || null } : {}),
        ...(dto.conversionFactor !== undefined ? { conversionFactor: dto.conversionFactor } : {}),
        ...(dto.packSize !== undefined ? { packSize: dto.packSize } : {}),
        ...(dto.mrp !== undefined ? { mrp: dto.mrp } : {}),
        ...(dto.reorderLevel !== undefined ? { reorderLevel: dto.reorderLevel } : {}),
        ...(dto.trackExpiry !== undefined ? { trackExpiry: dto.trackExpiry } : {}),
        ...(dto.hsnCode !== undefined ? { hsnCode: dto.hsnCode.trim() || null } : {}),
        ...(dto.gstRate !== undefined ? { gstRate: dto.gstRate } : {}),
        ...(dto.taxInclusive !== undefined ? { taxInclusive: dto.taxInclusive } : {}),
        ...(dto.wholesalePrice !== undefined ? { wholesalePrice: dto.wholesalePrice } : {}),
        ...(dto.minB2bQty !== undefined ? { minB2bQty: dto.minB2bQty } : {}),
      },
    });

    await this.audit?.log({
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'PRODUCT_UPDATE',
      entityType: 'PRODUCT',
      entityId: updated.id,
      before: {
        name: existing.name,
        price: existing.price,
        wholesalePrice: existing.wholesalePrice,
        minB2bQty: existing.minB2bQty,
      },
      after: {
        name: updated.name,
        price: updated.price,
        wholesalePrice: updated.wholesalePrice,
        minB2bQty: updated.minB2bQty,
      },
    });

    const availableStock = await this.inventory.getAvailableStock(id);
    return { ...updated, availableStock };
  }

  /**
   * Soft-deletes a product so historical order_items keep their foreign key intact (closes BIZ-06).
   */
  async remove(id: number, actor?: AuthUser) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }
    if (actor && Number(existing.storeId ?? 1) !== (actor.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: product belongs to another store');
    }

    await this.prisma.product.update({
      where: { id },
      data: { active: false },
    });
    return { message: 'Deleted Successfully' };
  }
}

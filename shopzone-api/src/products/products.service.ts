import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { r2 } from '../common/money';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductDto } from './dto/product.dto';
import { ProductScope, productsIn } from './product-view';

/** A product's on/off switches: `enabled` is whether it is sold at all, `showOnline` whether the storefront has it too. */
type ProductSwitch = 'enabled' | 'showOnline';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async findAll(storeId: number, scope: ProductScope) {
    const products = await this.prisma.product.findMany({
      where: { ...productsIn(scope), storeId: BigInt(storeId) },
      orderBy: { id: 'asc' },
    });
    const stockMap = await this.inventory.getAvailableStockMap(products.map((p) => p.id));
    return products.map((p) => ({
      ...p,
      availableStock: stockMap.get(Number(p.id)) ?? 0,
    }));
  }

  async findOne(id: number, scope: ProductScope) {
    const product = await this.prisma.product.findFirst({
      where: { id, ...productsIn(scope) },
    });
    if (!product) throw new NotFoundException(`Product not found with ID ${id}`);
    const availableStock = await this.inventory.getAvailableStock(Number(product.id));
    return { ...product, availableStock };
  }

  async create(dto: ProductDto, storeId = 1) {
    // MRP always includes GST, so next to a price with GST extra it is that price plus the tax.
    const priceWithGst = dto.taxInclusive === false ? r2(dto.price * (1 + (dto.gstRate ?? 0) / 100)) : dto.price;
    const product = await this.prisma.product.create({
      data: {
        storeId: BigInt(storeId),
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        price: dto.price,
        imageUrl: '',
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
        mrp: dto.mrp ?? priceWithGst,
        wholesalePrice: dto.wholesalePrice ?? null,
        minB2bQty: dto.minB2bQty ?? 1,
        reorderLevel: dto.reorderLevel ?? 10,
        trackExpiry: dto.trackExpiry ?? false,
        showOnline: dto.showOnline ?? true,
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
        purchaseRate: dto.initialCost ?? 0,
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
        ...(dto.showOnline !== undefined ? { showOnline: dto.showOnline } : {}),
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
        showOnline: existing.showOnline,
      },
      after: {
        name: updated.name,
        price: updated.price,
        wholesalePrice: updated.wholesalePrice,
        minB2bQty: updated.minB2bQty,
        showOnline: updated.showOnline,
      },
    });

    const availableStock = await this.inventory.getAvailableStock(id);
    return { ...updated, availableStock };
  }

  /**
   * Flips one of a product's switches. Changes nothing else, so the products list can call it without sending (and possibly
   * overwriting) the product's other details.
   */
  async setSwitch(
    id: number,
    name: ProductSwitch,
    on: boolean,
    actor?: AuthUser,
  ): Promise<{ id: number } & Partial<Record<ProductSwitch, boolean>>> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || !existing.active) {
      throw new NotFoundException(`Product not found with ID ${id}`);
    }
    if (actor && Number(existing.storeId ?? 1) !== (actor.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: product belongs to another store');
    }
    if (existing[name] === on) return { id, [name]: on };

    await this.prisma.product.update({ where: { id }, data: { [name]: on } });
    await this.audit?.log({
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'PRODUCT_UPDATE',
      entityType: 'PRODUCT',
      entityId: existing.id,
      before: { name: existing.name, [name]: existing[name] },
      after: { name: existing.name, [name]: on },
    });
    return { id, [name]: on };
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

import { Injectable, NotFoundException } from '@nestjs/common';
import { r2, sumBy } from '../common/money';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { productsIn } from '../products/product-view';
import type { LineOffer } from '../promos/line-offers';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import { CreatePosBillDto, PosBillItemInputDto } from './dto/pos.dto';
import { headerFigures } from './pos-money';

/** What the counter can sell and what a bill costs. Reads only; nothing here changes stock, money or a bill. */
@Injectable()
export class PosPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly gstCalculator: GstCalculatorService,
    private readonly settingsService: SettingsService,
    private readonly promosService: PromosService,
  ) {}

  async lookupProduct(code: string, storeId = 1) {
    const q = code.trim();
    if (!q) return [];
    const products = await this.prisma.product.findMany({
      where: {
        ...productsIn('in-use'),
        storeId: BigInt(storeId),
        OR: [
          { barcode: { equals: q } },
          { sku: { equals: q } },
          { name: { contains: q } },
        ],
      },
      take: 20,
      orderBy: { name: 'asc' },
    });
    const stockMap = await this.inventoryService.getAvailableStockMap(
      products.map((p) => p.id),
    );
    return products.map((p) => ({
      ...p,
      availableStock: stockMap.get(Number(p.id)) ?? 0,
    }));
  }

  /** The figures `createBill` would store for this input, for the counter screen to show and collect. */
  async quote(dto: CreatePosBillDto, storeId = 1) {
    const priced = await this.priceBill(dto, storeId);
    return {
      lines: priced.lines.map((line) => ({
        productId: Number(line.product.id),
        offerDiscount: line.offer.discount,
        offerLabel: line.offer.label,
      })),
      couponCode: priced.couponCode,
      couponDiscount: priced.couponDiscount,
      ...headerFigures(priced.lines.map(this.pricedFigures), priced.interState),
    };
  }

  /** Works out rates, the best offer per line, coupon and GST for a bill. Reads only. */
  async priceBill(
    dto: Pick<
      CreatePosBillDto,
      'items' | 'customerId' | 'placeOfSupplyStateCode' | 'couponCode'
    >,
    storeId: number,
    claimedCoupon: string | null = null,
  ) {
    const ids = [...new Set(dto.items.map((i) => BigInt(i.productId)))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, active: true },
    });
    const byId = new Map(products.map((p) => [Number(p.id), p]));
    const store = await this.settingsService.get(storeId);
    const posState = dto.placeOfSupplyStateCode?.trim() || store.stateCode;

    const wanted = dto.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product)
        throw new NotFoundException(
          `Product #${item.productId} not found or inactive`,
        );
      return {
        product,
        ...this.rateFor(item, product, Boolean(dto.customerId)),
        manualDiscount: r2(item.discountAmount ?? 0),
      };
    });
    const offers = await this.promosService.lineOffers(
      wanted.map((w) => ({
        productId: Number(w.product.id),
        category: w.product.category,
        unitPrice: w.unitPrice,
        quantity: w.quantity,
      })),
      'POS',
    );
    const discounted = wanted.map((w, idx) => ({ ...w, offer: offers[idx] }));
    const gross = sumBy(discounted, (l) =>
      Math.max(
        0,
        l.unitPrice * l.quantity - l.manualDiscount - l.offer.discount,
      ),
    );

    const code = dto.couponCode?.trim().toUpperCase();
    const coupon = code
      ? await this.promosService.validateCoupon(
          { code, orderAmount: gross, channel: 'POS' },
          { alreadyClaimed: claimedCoupon === code },
        )
      : null;
    const tax = this.gstCalculator.calculateInvoice(
      discounted.map((l) => ({
        productId: Number(l.product.id),
        unitPrice: l.unitPrice,
        quantity: l.quantity,
        gstRate: l.product.gstRate ?? 0,
        taxInclusive: l.product.taxInclusive ?? true,
        lineDiscount: r2(l.manualDiscount + l.offer.discount),
      })),
      store.stateCode,
      posState,
      coupon?.discountAmount ?? 0,
    );
    return {
      store,
      posState,
      interState: tax.isInterState,
      couponCode: coupon?.coupon.code ?? null,
      couponDiscount: coupon?.discountAmount ?? 0,
      lines: discounted.map((l, idx) => ({ ...l, tax: tax.lines[idx] })),
    };
  }

  /**
   * Quantity in base units and the rate per base unit. With no rate sent, a walk-in sale is charged MRP and a saved
   * customer the selling price.
   */
  private rateFor(
    item: PosBillItemInputDto,
    product: { conversionFactor: number; mrp: number | null; price: number },
    hasCustomer: boolean,
  ): { quantity: number; unitPrice: number } {
    const factor =
      item.unitMode === 'SECONDARY' && product.conversionFactor > 1
        ? product.conversionFactor
        : 1;
    const defaultRate =
      !hasCustomer && product.mrp !== null && product.mrp > 0
        ? product.mrp
        : product.price;
    return {
      quantity: item.qty * factor,
      unitPrice:
        item.unitPrice === undefined
          ? defaultRate
          : Math.round((item.unitPrice / factor) * 10000) / 10000,
    };
  }

  readonly pricedFigures = (line: {
    tax: {
      discountAmount: number;
      taxableAmount: number;
      taxAmount: number;
      lineTotal: number;
    };
  }) => ({
    discountAmount: line.tax.discountAmount,
    taxableAmount: line.tax.taxableAmount,
    taxAmount: line.tax.taxAmount,
    lineTotal: line.tax.lineTotal,
    cost: 0,
  });
}

export type PricedBill = Awaited<ReturnType<PosPricingService['priceBill']>>;
export type PricedLine = PricedBill['lines'][number] & {
  readonly offer: LineOffer;
};

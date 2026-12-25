import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { istMonthRange } from '../common/document-numbers';
import { PrismaService } from '../prisma/prisma.service';
import { Gstr2aReconcileDto, PortalNumbersDto } from './dto/analytics.dto';
import { r2 as round2 } from '../common/money';

/**
 * Town and PIN code for the e-invoice, read from the end of the store's address ("..., Hyderabad, Telangana - 500081").
 * Null when the address has no PIN: the government form needs the real one, so nothing is guessed.
 */
function placeFromAddress(address: string | null): { Loc: string; Pin: number } | null {
  const pin = /\b([1-9]\d{5})\b(?!.*\b[1-9]\d{5}\b)/.exec(address ?? '');
  if (!address || !pin) return null;
  const parts = address
    .slice(0, pin.index)
    .split(',')
    .map((part) => part.replace(/[\s-]+$/, '').trim())
    .filter(Boolean);
  return { Loc: parts.at(-2) ?? parts.at(-1) ?? address, Pin: Number(pin[1]) };
}

/** Data exchanged with the government GST portal: e-invoice export, the numbers it issues, and GSTR-2A matching. */
@Injectable()
export class GstFilingService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private normalizeInvoiceSource(source: string): 'ORDER' | 'POS' {
    const upper = (source || '').trim().toUpperCase();
    if (upper === 'ORDER' || upper === 'ONLINE') return 'ORDER';
    if (upper === 'POS') return 'POS';
    throw new BadRequestException(`Invalid invoice source "${source}". Must be ORDER or POS.`);
  }

  private formatNicDate(date: Date): string {
    const ist = new Date(date.getTime() + 330 * 60_000);
    const dd = String(ist.getUTCDate()).padStart(2, '0');
    const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${ist.getUTCFullYear()}`;
  }

  /**
   * Builds NIC E-Invoice v1.1 JSON payload for an Order or POS Bill, to upload to the government portal.
   * The seller's GSTIN and PIN code come from the store's own settings; without them there is no export, because a made-up
   * value would produce a document in someone else's name.
   */
  async getEinvoiceJson(source: string, id: number) {
    const kind = this.normalizeInvoiceSource(source);
    const store = await this.prisma.storeSettings.findFirst();
    const sellerState = store?.stateCode || '36';
    const sellerGstin = store?.gstin?.trim();
    if (!sellerGstin) {
      throw new BadRequestException('Add your GSTIN in Settings before exporting an e-invoice');
    }
    const sellerPlace = placeFromAddress(store?.address ?? null);
    if (!sellerPlace) {
      throw new BadRequestException('Add the 6-digit PIN code to the store address in Settings before exporting an e-invoice');
    }
    const sellerLegalName = store?.legalName || store?.storeName || 'ShopZone Retail Pvt Ltd';

    if (kind === 'ORDER') {
      const order = await this.prisma.order.findUnique({
        where: { id: BigInt(id) },
        include: {
          orderItems: { include: { product: true } },
          user: true,
        },
      });
      if (!order) {
        throw new NotFoundException(`Order #${id} not found`);
      }

      const invoiceNumber = order.orderNumber || `ORD-${order.id}`;
      const posState = order.placeOfSupplyStateCode || sellerState;
      const isInterState = posState !== sellerState;
      const totalAmount = round2(order.totalAmount ?? 0);
      const cgstVal = round2(order.cgstAmount ?? 0);
      const sgstVal = round2(order.sgstAmount ?? 0);
      const igstVal = round2(order.igstAmount ?? 0);
      const totalTax = round2(cgstVal + sgstVal + igstVal);
      const assVal = round2(totalAmount - totalTax);

      const ItemList = order.orderItems.map((item, idx) => {
        const qty = item.quantity;
        const unitPrice = round2(item.productPrice);
        const totAmt = round2(unitPrice * qty);
        const discount = round2(item.discountAmount ?? 0);
        const taxAmt = round2(item.taxAmount ?? 0);
        const assAmt = round2(item.taxableAmount ?? Math.max(0, totAmt - discount - taxAmt));
        const itemCgst = isInterState ? 0 : round2(taxAmt / 2);
        const itemSgst = isInterState ? 0 : round2(taxAmt - itemCgst);
        const itemIgst = isInterState ? taxAmt : 0;

        return {
          SlNo: String(idx + 1),
          PrdDesc: item.productName,
          IsServc: 'N',
          HsnCd: item.hsnCode || item.product?.hsnCode || '',
          Qty: qty,
          Unit: (item.product?.unit || 'PCS').toUpperCase(),
          UnitPrice: unitPrice,
          TotAmt: totAmt,
          Discount: discount,
          AssAmt: assAmt,
          GstRt: item.gstRate ?? item.product?.gstRate ?? 0,
          IgstAmt: itemIgst,
          CgstAmt: itemCgst,
          SgstAmt: itemSgst,
          TotItemVal: round2(assAmt + taxAmt),
        };
      });

      return {
        Version: '1.1',
        Irn: order.irn ?? null,
        AckNo: order.ackNo ?? null,
        EwbNo: order.ewayBillNo ?? null,
        ewayBillRequired: totalAmount > 50000,
        TranDtls: {
          TaxSch: 'GST',
          SupTyp: order.buyerGstin ? 'B2B' : 'B2C',
          RegRev: 'N',
          IgstOnIntra: 'N',
        },
        DocDtls: {
          Typ: 'INV',
          No: invoiceNumber,
          Dt: this.formatNicDate(order.orderDate),
        },
        SellerDtls: {
          Gstin: sellerGstin,
          LglNm: sellerLegalName,
          Addr1: store?.address ?? '',
          ...sellerPlace,
          Stcd: sellerState,
        },
        BuyerDtls: {
          Gstin: order.buyerGstin || 'URP',
          LglNm: order.user?.businessName || order.user?.name || 'Walk-in Customer',
          Pos: posState,
          Addr1: order.shippingAddress || 'Local',
          Stcd: posState,
        },
        ItemList,
        ValDtls: {
          AssVal: assVal,
          CgstVal: cgstVal,
          SgstVal: sgstVal,
          IgstVal: igstVal,
          Discount: round2(order.discountAmount ?? 0),
          RndOffAmt: round2(order.roundOff ?? 0),
          TotInvVal: totalAmount,
        },
        EwbDtls: {
          EwbNo: order.ewayBillNo ?? null,
          TransId: null,
          TransName: null,
          Distance: order.transportDistanceKm ?? 0,
          VehNo: order.vehicleNo ?? null,
          VehType: 'R',
        },
      };
    }

    const bill = await this.prisma.posBill.findUnique({
      where: { id: BigInt(id) },
      include: {
        items: { include: { product: true } },
        customer: true,
      },
    });
    if (!bill) {
      throw new NotFoundException(`POS Bill #${id} not found`);
    }

    const posState = bill.placeOfSupplyStateCode || sellerState;
    const isInterState = posState !== sellerState;
    const totalAmount = round2(bill.totalAmount ?? 0);
    const cgstVal = round2(bill.cgstAmount ?? 0);
    const sgstVal = round2(bill.sgstAmount ?? 0);
    const igstVal = round2(bill.igstAmount ?? 0);
    const totalTax = round2(cgstVal + sgstVal + igstVal);
    const assVal = round2(totalAmount - totalTax);

    const ItemList = bill.items.map((item, idx) => {
      const qty = item.qty;
      const unitPrice = round2(item.unitPrice);
      const totAmt = round2(unitPrice * qty);
      const discount = round2(item.discountAmount ?? 0);
      const taxAmt = round2(item.taxAmount ?? 0);
      const assAmt = round2(item.taxableAmount ?? Math.max(0, totAmt - discount - taxAmt));
      const itemCgst = isInterState ? 0 : round2(taxAmt / 2);
      const itemSgst = isInterState ? 0 : round2(taxAmt - itemCgst);
      const itemIgst = isInterState ? taxAmt : 0;

      return {
        SlNo: String(idx + 1),
        PrdDesc: item.productName,
        IsServc: 'N',
        HsnCd: item.hsnCode || item.product?.hsnCode || '',
        Qty: qty,
        Unit: (item.product?.unit || 'PCS').toUpperCase(),
        UnitPrice: unitPrice,
        TotAmt: totAmt,
        Discount: discount,
        AssAmt: assAmt,
        GstRt: item.gstRate ?? item.product?.gstRate ?? 0,
        IgstAmt: itemIgst,
        CgstAmt: itemCgst,
        SgstAmt: itemSgst,
        TotItemVal: round2(item.lineTotal ?? assAmt + taxAmt),
      };
    });

    return {
      Version: '1.1',
      Irn: bill.irn ?? null,
      AckNo: bill.ackNo ?? null,
      EwbNo: bill.ewayBillNo ?? null,
      ewayBillRequired: totalAmount > 50000,
      TranDtls: {
        TaxSch: 'GST',
        SupTyp: bill.buyerGstin ? 'B2B' : 'B2C',
        RegRev: 'N',
        IgstOnIntra: 'N',
      },
      DocDtls: {
        Typ: 'INV',
        No: bill.billNumber,
        Dt: this.formatNicDate(bill.createdAt),
      },
      SellerDtls: {
        Gstin: sellerGstin,
        LglNm: sellerLegalName,
        Addr1: store?.address ?? '',
        ...sellerPlace,
        Stcd: sellerState,
      },
      BuyerDtls: {
        Gstin: bill.buyerGstin || 'URP',
        LglNm: bill.customer?.businessName || bill.customerName || bill.customer?.name || 'Walk-in Customer',
        Pos: posState,
        Addr1: 'Counter Sale',
        Stcd: posState,
      },
      ItemList,
      ValDtls: {
        AssVal: assVal,
        CgstVal: cgstVal,
        SgstVal: sgstVal,
        IgstVal: igstVal,
        Discount: round2(bill.discountAmount ?? 0),
        RndOffAmt: round2(bill.roundOff ?? 0),
        TotInvVal: totalAmount,
      },
      EwbDtls: {
        EwbNo: bill.ewayBillNo ?? null,
        TransId: null,
        TransName: null,
        Distance: bill.transportDistanceKm ?? 0,
        VehNo: bill.vehicleNo ?? null,
        VehType: 'R',
      },
    };
  }

  /**
   * Saves the IRN, acknowledgement and e-way bill numbers that the government portal gave for an invoice. The app is not
   * connected to the portal, so it never produces these numbers itself: staff copy them in. Only the given fields change.
   */
  async savePortalNumbers(source: string, id: number, dto: PortalNumbersDto) {
    const kind = this.normalizeInvoiceSource(source);
    const data = {
      ...(dto.irn !== undefined ? { irn: dto.irn.trim().toLowerCase() || null } : {}),
      ...(dto.ackNo !== undefined ? { ackNo: dto.ackNo.trim() || null } : {}),
      ...(dto.ewayBillNo !== undefined ? { ewayBillNo: dto.ewayBillNo.trim() || null } : {}),
      ...(dto.vehicleNo !== undefined ? { vehicleNo: dto.vehicleNo.trim().toUpperCase() || null } : {}),
      ...(dto.transportDistanceKm !== undefined ? { transportDistanceKm: dto.transportDistanceKm } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('Enter at least one number to save');
    const numbers = {
      irn: true,
      ackNo: true,
      ewayBillNo: true,
      vehicleNo: true,
      transportDistanceKm: true,
      totalAmount: true,
    } as const;
    const where = { id: BigInt(id) };
    const saved =
      kind === 'ORDER'
        ? await this.prisma.order.update({ where, data, select: { ...numbers, orderNumber: true } })
        : await this.prisma.posBill.update({ where, data, select: { ...numbers, billNumber: true } });
    const invoiceNumber = 'billNumber' in saved ? saved.billNumber : (saved.orderNumber ?? `ORD-${id}`);
    const { irn, ackNo, ewayBillNo, vehicleNo, transportDistanceKm, totalAmount } = saved;
    return {
      source: kind,
      id,
      invoiceNumber,
      totalAmount,
      ewayBillRequired: totalAmount > 50000,
      irn,
      ackNo,
      ewayBillNo,
      vehicleNo,
      transportDistanceKm,
    };
  }

  /**
   * Reconciles uploaded GSTR-2A / 2B supplier entries against PurchaseBills for the caller's store.
   */
  async reconcileGstr2a(dto: Gstr2aReconcileDto, storeId = 1) {
    let billDateFilter: { gte: Date; lt: Date } | undefined;
    if (dto.month?.trim()) {
      const range = istMonthRange(dto.month);
      if (!range) throw new BadRequestException('month must be in YYYY-MM format, 01 to 12');
      billDateFilter = { gte: range.start, lt: range.end };
    }

    const purchaseBills = await this.prisma.purchaseBill.findMany({
      where: {
        supplier: { storeId: BigInt(storeId) },
        ...(billDateFilter ? { billDate: billDateFilter } : {}),
      },
      include: { supplier: true },
      orderBy: { billDate: 'asc' },
    });

    const makeKey = (gstin: string | null | undefined, billNo: string | null | undefined) =>
      `${(gstin || '').trim().toUpperCase()}::${(billNo || '').trim().toUpperCase()}`;

    const booksMap = new Map<string, typeof purchaseBills[number]>();
    for (const pb of purchaseBills) {
      booksMap.set(makeKey(pb.supplier?.gstin, pb.supplierBillNo), pb);
    }

    const matchedBookKeys = new Set<string>();
    type ReconcileStatus = 'MATCHED' | 'MISMATCHED' | 'MISSING_IN_BOOKS' | 'MISSING_IN_PORTAL';
    type ReconcileRow = {
      status: ReconcileStatus;
      supplierGstin: string;
      supplierName: string | null;
      supplierBillNo: string;
      billDate: string | null;
      booksTaxable: number | null;
      booksTax: number | null;
      booksTotal: number | null;
      portalTaxable: number | null;
      portalTax: number | null;
      portalTotal: number | null;
      taxDiff: number;
      totalDiff: number;
    };

    const rows: ReconcileRow[] = [];
    let matched = 0;
    let mismatched = 0;
    let missingInBooks = 0;
    let missingInPortal = 0;
    let eligibleItc = 0;
    let atRiskItc = 0;

    for (const entry of dto.entries) {
      const key = makeKey(entry.supplierGstin, entry.supplierBillNo);
      const book = booksMap.get(key);
      const portalTaxable = round2(entry.taxableAmount);
      const portalTax = round2(entry.taxAmount);
      const portalTotal = round2(entry.totalAmount);

      if (!book) {
        missingInBooks += 1;
        atRiskItc = round2(atRiskItc + portalTax);
        rows.push({
          status: 'MISSING_IN_BOOKS',
          supplierGstin: entry.supplierGstin.trim().toUpperCase(),
          supplierName: null,
          supplierBillNo: entry.supplierBillNo.trim(),
          billDate: entry.billDate ?? null,
          booksTaxable: null,
          booksTax: null,
          booksTotal: null,
          portalTaxable,
          portalTax,
          portalTotal,
          taxDiff: round2(-portalTax),
          totalDiff: round2(-portalTotal),
        });
        continue;
      }

      matchedBookKeys.add(key);
      const booksTaxable = round2(book.subtotal);
      const booksTax = round2((book.cgstAmount ?? 0) + (book.sgstAmount ?? 0) + (book.igstAmount ?? 0));
      const booksTotal = round2(book.totalAmount);

      const isMatch =
        Math.abs(booksTaxable - portalTaxable) <= 1 &&
        Math.abs(booksTax - portalTax) <= 1 &&
        Math.abs(booksTotal - portalTotal) <= 1;

      if (isMatch) {
        matched += 1;
        eligibleItc = round2(eligibleItc + booksTax);
      } else {
        mismatched += 1;
        atRiskItc = round2(atRiskItc + Math.max(booksTax, portalTax));
      }

      rows.push({
        status: isMatch ? 'MATCHED' : 'MISMATCHED',
        supplierGstin: entry.supplierGstin.trim().toUpperCase(),
        supplierName: book.supplier?.name ?? null,
        supplierBillNo: book.supplierBillNo,
        billDate: book.billDate.toISOString(),
        booksTaxable,
        booksTax,
        booksTotal,
        portalTaxable,
        portalTax,
        portalTotal,
        taxDiff: round2(booksTax - portalTax),
        totalDiff: round2(booksTotal - portalTotal),
      });
    }

    for (const pb of purchaseBills) {
      const key = makeKey(pb.supplier?.gstin, pb.supplierBillNo);
      if (matchedBookKeys.has(key)) continue;

      missingInPortal += 1;
      const booksTaxable = round2(pb.subtotal);
      const booksTax = round2((pb.cgstAmount ?? 0) + (pb.sgstAmount ?? 0) + (pb.igstAmount ?? 0));
      const booksTotal = round2(pb.totalAmount);
      atRiskItc = round2(atRiskItc + booksTax);

      rows.push({
        status: 'MISSING_IN_PORTAL',
        supplierGstin: (pb.supplier?.gstin || 'UNREGISTERED').toUpperCase(),
        supplierName: pb.supplier?.name ?? null,
        supplierBillNo: pb.supplierBillNo,
        billDate: pb.billDate.toISOString(),
        booksTaxable,
        booksTax,
        booksTotal,
        portalTaxable: null,
        portalTax: null,
        portalTotal: null,
        taxDiff: booksTax,
        totalDiff: booksTotal,
      });
    }

    return {
      month: dto.month?.trim() || null,
      summary: {
        matched,
        mismatched,
        missingInBooks,
        missingInPortal,
        eligibleItc,
        atRiskItc,
      },
      rows,
    };
  }
}

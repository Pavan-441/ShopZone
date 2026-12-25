import type { PosCustomerProfile, Product } from '../../core/models';

export type UnitMode = 'BASE' | 'SECONDARY';
export type CustomerMode = 'walkin' | 'profile';

export interface CartLine {
  product: Product;
  qty: number;
  unitPrice: number;
  discountAmount: number;
  unitMode?: UnitMode;
}

export interface TenderLine {
  method: 'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT';
  amount: string;
  referenceNo: string;
}

export interface PosDraftState {
  lines: CartLine[];
  heldBillId: number | null;
  editingBillId: number | null;
  editingBillNumber: string | null;
  autoFullSettle: boolean;
  customerMode: CustomerMode;
  selectedCustomer: PosCustomerProfile | null;
  customerName: string;
  customerPhone: string;
  buyerGstin: string;
  couponCode: string;
  couponDiscount: number;
  appliedCoupon: string | null;
  payments: TenderLine[];
}

import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../core/api';
import { errorMessage, formatINR, type PosBill, type PosCustomerProfile, type PosQuote, type Product } from '../../core/models';
import { billTotals, effectiveRate, offerAt } from './billing';
import type { CartLine, CustomerMode, PosDraftState, TenderLine, UnitMode } from './types';

/**
 * The bill being made at the counter: its lines, customer, coupon and payments, with the totals worked out from them.
 * It is kept in the browser under `draftKey` so a refresh does not lose it.
 */
export function usePosBill(draftKey: string) {
  const toast = useToast();
  const hydratedDraftKeyRef = useRef<string | null>(null);

  const [lines, setLines] = useState<CartLine[]>([]);
  const [heldBillId, setHeldBillId] = useState<number | null>(null);
  const [editingBillId, setEditingBillId] = useState<number | null>(null);
  const [editingBillNumber, setEditingBillNumber] = useState<string | null>(null);
  const [autoFullSettle, setAutoFullSettle] = useState(true);
  const [customerMode, setCustomerMode] = useState<'walkin' | 'profile'>('walkin');
  const [selectedCustomer, setSelectedCustomer] = useState<PosCustomerProfile | null>(null);
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState<PosCustomerProfile[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  // Scheme or clearance discount per bill line, from the API's quote, so the screen shows what will be charged.
  const [offers, setOffers] = useState<PosQuote['lines']>([]);
  const [payments, setPayments] = useState<TenderLine[]>([{ method: 'CASH', amount: '', referenceNo: '' }]);

  // Restore in-progress POS cart/bill across browser refreshes (scoped per store & admin)
  useEffect(() => {
    hydratedDraftKeyRef.current = null;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<PosDraftState>;
        if (Array.isArray(saved.lines)) setLines(saved.lines);
        if (saved.heldBillId !== undefined) setHeldBillId(saved.heldBillId ?? null);
        if (saved.editingBillId !== undefined) setEditingBillId(saved.editingBillId ?? null);
        if (saved.editingBillNumber !== undefined) setEditingBillNumber(saved.editingBillNumber ?? null);
        if (typeof saved.autoFullSettle === 'boolean') setAutoFullSettle(saved.autoFullSettle);
        if (saved.customerMode === 'walkin' || saved.customerMode === 'profile') setCustomerMode(saved.customerMode);
        if (saved.selectedCustomer !== undefined) setSelectedCustomer(saved.selectedCustomer ?? null);
        if (typeof saved.customerName === 'string') setCustomerName(saved.customerName);
        if (typeof saved.customerPhone === 'string') setCustomerPhone(saved.customerPhone);
        if (typeof saved.buyerGstin === 'string') setBuyerGstin(saved.buyerGstin);
        if (typeof saved.couponCode === 'string') setCouponCode(saved.couponCode);
        if (typeof saved.couponDiscount === 'number') setCouponDiscount(saved.couponDiscount);
        if (saved.appliedCoupon !== undefined) setAppliedCoupon(saved.appliedCoupon ?? null);
        if (Array.isArray(saved.payments) && saved.payments.length > 0) setPayments(saved.payments);
      }
    } catch {
      localStorage.removeItem(draftKey);
    } finally {
      hydratedDraftKeyRef.current = draftKey;
    }
  }, [draftKey]);

  useEffect(() => {
    if (hydratedDraftKeyRef.current !== draftKey) return;
    const isEmpty =
      lines.length === 0 &&
      heldBillId === null &&
      editingBillId === null &&
      !selectedCustomer &&
      !customerName &&
      !customerPhone &&
      !buyerGstin &&
      !appliedCoupon;
    if (isEmpty) {
      localStorage.removeItem(draftKey);
      return;
    }
    const draft: PosDraftState = {
      lines,
      heldBillId,
      editingBillId,
      editingBillNumber,
      autoFullSettle,
      customerMode,
      selectedCustomer,
      customerName,
      customerPhone,
      buyerGstin,
      couponCode,
      couponDiscount,
      appliedCoupon,
      payments,
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftKey,
    lines,
    heldBillId,
    editingBillId,
    editingBillNumber,
    autoFullSettle,
    customerMode,
    selectedCustomer,
    customerName,
    customerPhone,
    buyerGstin,
    couponCode,
    couponDiscount,
    appliedCoupon,
    payments,
  ]);

  useEffect(() => {
    if (customerMode !== 'profile' || selectedCustomer) return;
    const t = setTimeout(async () => {
      try {
        const list = await api.searchPosCustomers(custQuery.trim());
        setCustResults(list);
      } catch {
        // ignore transient search errors
      }
    }, 180);
    return () => clearTimeout(t);
  }, [custQuery, customerMode, selectedCustomer]);

  const { grossSubtotal, taxableSubtotal, totalTax, lineTaxes, netPayable } = billTotals(lines, offers, couponDiscount);
  const offerFor = (idx: number) => offerAt(lines, offers, idx);
  const totalPaid = Number(
    payments.reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2),
  );
  const balanceDue = Number((netPayable - totalPaid).toFixed(2));

  function quoteInput() {
    return {
      customerId: selectedCustomer?.id,
      placeOfSupplyStateCode: selectedCustomer?.stateCode || undefined,
      couponCode: appliedCoupon || undefined,
      items: lines.map((l) => ({
        productId: l.product.id,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        unitMode: l.unitMode ?? ('BASE' as const),
      })),
    };
  }

  useEffect(() => {
    if (lines.length === 0) {
      setOffers([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const quote = await api.quotePosBill(quoteInput());
        if (stale) return;
        setOffers(quote.lines);
        setCouponDiscount(quote.couponDiscount);
      } catch {
        // Shown when the bill is submitted, where the same quote is asked for again.
      }
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [lines, selectedCustomer, appliedCoupon]);

  // Default to 100% settlement whenever total changes unless user manually edits for partial Baaki
  useEffect(() => {
    if (!autoFullSettle) return;
    setPayments((prev) => {
      if (prev.length === 0) return [{ method: 'CASH', amount: netPayable > 0 ? String(netPayable) : '', referenceNo: '' }];
      const next = [...prev];
      next[0] = { ...next[0], amount: netPayable > 0 ? String(netPayable) : '' };
      return next;
    });
  }, [netPayable, autoFullSettle]);

  const computeEffectiveRate = (
    p: Product,
    qty: number,
    unitMode: UnitMode = 'BASE',
    profile: PosCustomerProfile | null = selectedCustomer,
    mode: CustomerMode = customerMode,
  ): number => effectiveRate(p, qty, unitMode, profile, mode);

  function selectCustomerProfile(profile: PosCustomerProfile | null, nextMode?: 'walkin' | 'profile') {
    const resolvedMode = nextMode ?? (profile ? 'profile' : customerMode);
    setSelectedCustomer(profile);
    if (profile) {
      setCustomerName(profile.businessName ? `${profile.businessName} (${profile.name})` : profile.name);
      setCustomerPhone(profile.phone ?? '');
      setBuyerGstin(profile.gstin ?? '');
    } else {
      setCustomerName('');
      setCustomerPhone('');
      setBuyerGstin('');
    }
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        unitPrice: computeEffectiveRate(l.product, l.qty, l.unitMode ?? 'BASE', profile, resolvedMode),
      })),
    );
  }

  function addProduct(p: Product) {
    if ((p.availableStock ?? 0) <= 0) {
      toast.error(`${p.name} is out of stock (add stock via Stock & Batches or Purchase)`);
      return;
    }
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = next[idx].qty + 1;
        const mode = next[idx].unitMode ?? 'BASE';
        next[idx] = {
          ...next[idx],
          qty: nextQty,
          unitPrice: computeEffectiveRate(p, nextQty, mode),
        };
        return next;
      }
      return [...prev, { product: p, qty: 1, unitPrice: computeEffectiveRate(p, 1, 'BASE'), discountAmount: 0 }];
    });
  }

  function updateLinePrice(productId: number, price: number) {
    if (Number.isNaN(price) || price < 0) return;
    setLines((prev) => prev.map((l) => (l.product.id === productId ? { ...l, unitPrice: price } : l)));
  }

  function updateQty(productId: number, delta: number) {
    setLines((prev) =>
      prev
        .map((l) => {
          if (l.product.id !== productId) return l;
          const nextQty = l.qty + delta;
          if (nextQty <= 0) return { ...l, qty: 0 };
          return {
            ...l,
            qty: nextQty,
            unitPrice: computeEffectiveRate(l.product, nextQty, l.unitMode ?? 'BASE'),
          };
        })
        .filter((l) => l.qty > 0),
    );
  }

  function clearBill() {
    setLines([]);
    setHeldBillId(null);
    setEditingBillId(null);
    setEditingBillNumber(null);
    setAutoFullSettle(true);
    setCustomerMode('walkin');
    setSelectedCustomer(null);
    setCustQuery('');
    setCustomerName('');
    setCustomerPhone('');
    setBuyerGstin('');
    setCouponCode('');
    setAppliedCoupon(null);
    setCouponDiscount(0);
    setPayments([{ method: 'CASH', amount: '', referenceNo: '' }]);
    localStorage.removeItem(draftKey);
  }

  async function applyCoupon() {
    const code = couponCode.trim().toUpperCase();
    if (!code || grossSubtotal <= 0) return;
    try {
      const res = await api.validateCoupon({ code, orderAmount: grossSubtotal, channel: 'POS' });
      setAppliedCoupon(res.coupon.code);
      setCouponDiscount(res.discountAmount);
      toast.success(`Coupon ${res.coupon.code} applied (-${formatINR(res.discountAmount)})`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponDiscount(0);
      toast.error(errorMessage(err));
    }
  }

  async function startEditBill(b: PosBill) {
    try {
      const [all, customers] = await Promise.all([
        api.getProducts(),
        b.customerId ? api.searchPosCustomers('') : Promise.resolve([]),
      ]);
      const map = new Map(all.map((p) => [p.id, p]));
      const loadedLines: CartLine[] = b.items.map((item) => {
        const prod = map.get(item.productId) ?? {
          id: item.productId,
          name: item.productName,
          price: item.unitPrice,
          availableStock: 999,
        };
        return {
          product: prod,
          qty: item.qty,
          unitPrice: item.unitPrice,
          discountAmount: item.manualDiscount ?? item.discountAmount,
          unitMode: (item as { unitMode?: 'BASE' | 'SECONDARY' }).unitMode ?? 'BASE',
        };
      });
      setLines(loadedLines);
      setEditingBillId(b.id);
      setEditingBillNumber(b.billNumber);
      setHeldBillId(null);
      setCouponCode(b.couponCode ?? '');
      setAppliedCoupon(b.couponCode ?? null);
      setCouponDiscount(0);

      const matchedCust = b.customerId ? customers.find((c) => c.id === b.customerId) ?? null : null;
      if (matchedCust) {
        setCustomerMode('profile');
        setSelectedCustomer(matchedCust);
      } else {
        setCustomerMode('walkin');
        setSelectedCustomer(null);
      }
      setCustomerName(b.customerName ?? '');
      setCustomerPhone(b.customerPhone ?? '');
      setBuyerGstin(b.buyerGstin ?? '');

      const nonKhataPayments = b.payments.filter((p) => p.method !== 'KHATA_CREDIT');
      if (nonKhataPayments.length > 0) {
        setAutoFullSettle(false);
        setPayments(
          nonKhataPayments.map((p) => ({
            method: p.method as TenderLine['method'],
            amount: String(p.amount),
            referenceNo: p.referenceNo ?? '',
          })),
        );
      } else {
        setAutoFullSettle(true);
        setPayments([{ method: 'CASH', amount: String(b.totalAmount), referenceNo: '' }]);
      }
      toast.info(`Editing ${b.billNumber} — add/edit items and click Update & Print`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function recallHeldBill(b: PosBill) {
    try {
      const [all, customers] = await Promise.all([
        api.getProducts(),
        b.customerId ? api.searchPosCustomers('') : Promise.resolve([]),
      ]);
      const map = new Map(all.map((p) => [p.id, p]));
      const recalled: CartLine[] = b.items.map((item) => {
        const prod = map.get(item.productId) ?? {
          id: item.productId,
          name: item.productName,
          price: item.unitPrice,
          availableStock: 999,
        };
        return {
          product: prod,
          qty: item.qty,
          unitPrice: item.unitPrice,
          discountAmount: item.manualDiscount ?? item.discountAmount,
          unitMode: (item as { unitMode?: 'BASE' | 'SECONDARY' }).unitMode ?? 'BASE',
        };
      });
      setLines(recalled);
      setEditingBillId(null);
      setEditingBillNumber(null);
      setHeldBillId(b.id);
      setCouponCode(b.couponCode ?? '');
      setAppliedCoupon(b.couponCode ?? null);
      setCouponDiscount(0);

      const matchedCust = b.customerId ? customers.find((c) => c.id === b.customerId) ?? null : null;
      if (matchedCust) {
        setCustomerMode('profile');
        setSelectedCustomer(matchedCust);
      } else {
        setCustomerMode('walkin');
        setSelectedCustomer(null);
      }
      setCustomerName(b.customerName ?? '');
      setCustomerPhone(b.customerPhone ?? '');
      setBuyerGstin(b.buyerGstin ?? '');
      toast.info(`Recalled ${b.billNumber}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return {
    lines,
    setLines,
    heldBillId,
    editingBillId,
    editingBillNumber,
    setAutoFullSettle,
    customerMode,
    setCustomerMode,
    selectedCustomer,
    setSelectedCustomer,
    custQuery,
    setCustQuery,
    custResults,
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    buyerGstin,
    setBuyerGstin,
    couponCode,
    setCouponCode,
    couponDiscount,
    setCouponDiscount,
    appliedCoupon,
    setOffers,
    payments,
    setPayments,
    taxableSubtotal,
    totalTax,
    lineTaxes,
    netPayable,
    totalPaid,
    balanceDue,
    offerFor,
    quoteInput,
    computeEffectiveRate,
    selectCustomerProfile,
    addProduct,
    updateLinePrice,
    updateQty,
    clearBill,
    applyCoupon,
    startEditBill,
    recallHeldBill,
  };
}

export type PosBillState = ReturnType<typeof usePosBill>;

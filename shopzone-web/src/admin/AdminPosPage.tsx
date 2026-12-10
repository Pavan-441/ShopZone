import { useEffect, useRef, useState } from 'react';
import { ProductImage } from '../components/ProductImage';
import { useLang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type PosBill, type PosCustomerProfile, type PosShift, type Product } from '../core/models';

interface CartLine {
  product: Product;
  qty: number;
  unitPrice: number;
  discountAmount: number;
  unitMode?: 'BASE' | 'SECONDARY';
}

interface TenderLine {
  method: 'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT';
  amount: string;
  referenceNo: string;
}

export function AdminPosPage() {
  const { settings } = useSettings();
  const { t } = useLang();
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement>(null);

  const [catalogView, setCatalogView] = useState<'tiles' | 'list'>('tiles');
  const [baakiModalOpen, setBaakiModalOpen] = useState(false);
  const [baakiCustomer, setBaakiCustomer] = useState<PosCustomerProfile | null>(null);
  const [baakiQuery, setBaakiQuery] = useState('');
  const [baakiResults, setBaakiResults] = useState<PosCustomerProfile[]>([]);
  const [baakiAmount, setBaakiAmount] = useState('');
  const [baakiMode, setBaakiMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [baakiNotes, setBaakiNotes] = useState('');
  const [savingBaaki, setSavingBaaki] = useState(false);

  const [shift, setShift] = useState<PosShift | null>(null);
  const [loadingShift, setLoadingShift] = useState(true);
  const [shiftModal, setShiftModal] = useState<'open' | 'close' | null>(null);
  const [openingCash, setOpeningCash] = useState('1000');
  const [actualCash, setActualCash] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [heldBillId, setHeldBillId] = useState<number | null>(null);
  const [editingBillId, setEditingBillId] = useState<number | null>(null);
  const [editingBillNumber, setEditingBillNumber] = useState<string | null>(null);
  const [autoFullSettle, setAutoFullSettle] = useState(true);
  const [receiptMode, setReceiptMode] = useState<'thermal' | 'a4'>('thermal');

  const [customerMode, setCustomerMode] = useState<'walkin' | 'profile'>('walkin');
  const [selectedCustomer, setSelectedCustomer] = useState<PosCustomerProfile | null>(null);
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState<PosCustomerProfile[]>([]);
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [savingCust, setSavingCust] = useState(false);
  const [custForm, setCustForm] = useState({
    businessName: '',
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    stateCode: '36',
    isWholesale: false,
    creditLimit: '0',
  });

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);

  const [payments, setPayments] = useState<TenderLine[]>([{ method: 'CASH', amount: '', referenceNo: '' }]);
  const [submitting, setSubmitting] = useState(false);

  const [bills, setBills] = useState<PosBill[]>([]);
  const [receiptBill, setReceiptBill] = useState<PosBill | null>(null);

  async function refresh() {
    try {
      const [s, b, p] = await Promise.all([
        api.getCurrentPosShift(),
        api.getPosBills(),
        api.getProducts(),
      ]);
      setShift(s);
      setBills(b);
      if (!query.trim()) setResults(p.slice(0, 12));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoadingShift(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        if (!query.trim()) {
          const all = await api.getProducts();
          setResults(all.slice(0, 12));
        } else {
          const found = await api.lookupPosProduct(query.trim());
          setResults(found);
        }
      } catch {
        // ignore transient lookup errors
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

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

  useEffect(() => {
    if (!baakiModalOpen || baakiCustomer) return;
    const timer = setTimeout(async () => {
      try {
        const list = await api.searchPosCustomers(baakiQuery.trim());
        setBaakiResults(list);
      } catch {
        // ignore transient search errors
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [baakiQuery, baakiModalOpen, baakiCustomer]);

  function openCollectBaakiModal() {
    setBaakiCustomer(selectedCustomer);
    setBaakiQuery('');
    setBaakiAmount(selectedCustomer && selectedCustomer.currentBalance > 0 ? String(selectedCustomer.currentBalance) : '');
    setBaakiMode('CASH');
    setBaakiNotes('Baaki collected at POS counter');
    setBaakiModalOpen(true);
  }

  async function handleCollectBaaki(e: React.FormEvent) {
    e.preventDefault();
    if (!baakiCustomer) {
      toast.error('Select a customer first');
      return;
    }
    const amt = Number(baakiAmount);
    if (!amt || amt <= 0) {
      toast.error('Enter a valid collection amount');
      return;
    }
    setSavingBaaki(true);
    try {
      const res = await api.adjustCustomerKhata(baakiCustomer.id, {
        entryType: 'CREDIT',
        amount: amt,
        paymentMode: baakiMode,
        notes: baakiNotes.trim() || 'POS Baaki collection',
      });
      toast.success(`Collected ${formatINR(amt)} from ${baakiCustomer.businessName || baakiCustomer.name}`);
      if (selectedCustomer && selectedCustomer.id === baakiCustomer.id) {
        setSelectedCustomer({
          ...selectedCustomer,
          currentBalance: res.user.currentBalance,
          availableCredit: Math.max(0, selectedCustomer.creditLimit - res.user.currentBalance),
        });
      }
      setBaakiModalOpen(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingBaaki(false);
    }
  }

  function buildWhatsAppUrl(bill: PosBill): string {
    const store = settings?.storeName || 'ShopZone';
    const paid = bill.paidAmount ?? Math.max(0, bill.totalAmount - (bill.dueAmount ?? 0));
    const due = bill.dueAmount ?? 0;
    const linesText = [
      `*${store}*`,
      `Bill No: ${bill.billNumber}`,
      `Total: ${formatINR(bill.totalAmount)}`,
      `Paid: ${formatINR(paid)}`,
      due > 0 ? `Baaki Due: ${formatINR(due)}` : 'Status: Paid in Full',
      'Thank you for shopping with us!',
    ].join('\n');
    const digits = (bill.customerPhone || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${phone}?text=${encodeURIComponent(linesText)}`;
  }

  // Keyboard shortcuts: F2 focus search, F8 hold, F9 complete
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F8' && lines.length > 0) {
        e.preventDefault();
        void submitBill(true);
      } else if (e.key === 'F9' && lines.length > 0) {
        e.preventDefault();
        void submitBill(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const grossSubtotal = Number(
    lines.reduce((s, l) => s + l.unitPrice * l.qty - l.discountAmount, 0).toFixed(2),
  );
  const netPayable = Math.max(0, Math.round(grossSubtotal - couponDiscount));
  const totalPaid = Number(
    payments.reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2),
  );
  const balanceDue = Number((netPayable - totalPaid).toFixed(2));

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

  function computeEffectiveRate(
    p: Product,
    qty: number,
    unitMode: 'BASE' | 'SECONDARY' = 'BASE',
    profile: PosCustomerProfile | null = selectedCustomer,
    _mode: 'walkin' | 'profile' = customerMode,
  ): number {
    const cf = unitMode === 'SECONDARY' && (p.conversionFactor ?? 1) > 1 ? (p.conversionFactor ?? 1) : 1;
    const effectiveUnits = qty * cf;
    const minBulk = p.minB2bQty ?? 1;
    const qualifiesWholesale =
      p.wholesalePrice != null &&
      (profile?.role === 'B2B_BUYER' || (minBulk > 1 && effectiveUnits >= minBulk));
    const perBaseUnit = qualifiesWholesale && p.wholesalePrice != null ? p.wholesalePrice : p.price;
    return Math.round(perBaseUnit * cf * 100) / 100;
  }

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

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setSavingCust(true);
    try {
      const created = await api.createPosCustomer({
        name: custForm.name,
        businessName: custForm.businessName || undefined,
        phone: custForm.phone,
        email: custForm.email || undefined,
        gstin: custForm.gstin || undefined,
        address: custForm.address || undefined,
        stateCode: custForm.stateCode || '36',
        isWholesale: custForm.isWholesale,
        creditLimit: Number(custForm.creditLimit || 0),
      });
      toast.success(`Profile created for ${created.businessName || created.name}`);
      setCustModalOpen(false);
      setCustForm({
        businessName: '',
        name: '',
        phone: '',
        email: '',
        gstin: '',
        address: '',
        stateCode: '36',
        isWholesale: false,
        creditLimit: '0',
      });
      setCustomerMode('profile');
      selectCustomerProfile(created);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingCust(false);
    }
  }

  function addProduct(p: Product) {
    if ((p.availableStock ?? 0) <= 0) {
      toast.error(`${p.name} is out of stock`);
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

  async function submitBill(hold: boolean) {
    if (!shift) {
      toast.info('Please open a POS shift first to hold or complete this bill');
      setShiftModal('open');
      return;
    }
    if (lines.length === 0) return;

    const validPayments = payments
      .map((p) => ({
        method: p.method,
        amount: Number(p.amount) || 0,
        referenceNo: p.referenceNo.trim() || undefined,
      }))
      .filter((p) => p.amount > 0);

    if (!hold && validPayments.length === 0 && !selectedCustomer) {
      validPayments.push({ method: 'CASH', amount: netPayable, referenceNo: undefined });
    }
    if (!hold && totalPaid + 0.01 < netPayable && !selectedCustomer) {
      toast.error('Select a Shop / Customer profile to leave remaining balance as Baaki (Khata)');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        hold,
        customerId: selectedCustomer?.id,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        buyerGstin: buyerGstin.trim().toUpperCase() || undefined,
        placeOfSupplyStateCode: selectedCustomer?.stateCode || undefined,
        couponCode: appliedCoupon || undefined,
        items: lines.map((l) => ({
          productId: l.product.id,
          qty: l.qty,
          unitPrice: l.unitPrice,
          discountAmount: l.discountAmount,
          unitMode: l.unitMode ?? 'BASE',
        })),
        payments: hold ? undefined : validPayments,
      };

      const saved = editingBillId
        ? await api.updatePosBill(editingBillId, payload)
        : !hold && heldBillId
          ? await api.completeHeldPosBill(heldBillId, { ...payload, payments: validPayments })
          : await api.createPosBill(payload);

      toast.success(
        editingBillId
          ? `Bill ${saved.billNumber} updated`
          : hold
            ? `Bill ${saved.billNumber} held`
            : `Bill ${saved.billNumber} completed`,
      );
      clearBill();
      if (!hold) setReceiptBill(saved);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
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
        return { product: prod, qty: item.qty, unitPrice: item.unitPrice, discountAmount: item.discountAmount };
      });
      setLines(loadedLines);
      setEditingBillId(b.id);
      setEditingBillNumber(b.billNumber);
      setHeldBillId(null);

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
      const all = await api.getProducts();
      const map = new Map(all.map((p) => [p.id, p]));
      const recalled: CartLine[] = [];
      for (const item of b.items) {
        const prod = map.get(item.productId) ?? {
          id: item.productId,
          name: item.productName,
          price: item.unitPrice,
          availableStock: 999,
        };
        recalled.push({ product: prod, qty: item.qty, unitPrice: item.unitPrice, discountAmount: item.discountAmount });
      }
      setLines(recalled);
      setHeldBillId(b.id);
      setCustomerName(b.customerName ?? '');
      setCustomerPhone(b.customerPhone ?? '');
      setBuyerGstin(b.buyerGstin ?? '');
      toast.info(`Recalled ${b.billNumber}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    try {
      const s = await api.openPosShift({ openingCash: Number(openingCash || 0), notes: shiftNotes || undefined });
      setShift(s);
      setShiftModal(null);
      setShiftNotes('');
      toast.success(`Shift #${s.id} opened`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    if (!shift) return;
    try {
      const closed = await api.closePosShift(shift.id, {
        actualCash: Number(actualCash || 0),
        notes: shiftNotes || undefined,
      });
      toast.info(`Shift #${closed.id} closed · Variance ${formatINR(closed.variance ?? 0)}`);
      setShift(null);
      setShiftModal(null);
      setActualCash('');
      setShiftNotes('');
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function voidBill(b: PosBill) {
    try {
      await api.voidPosBill(b.id, 'Voided at POS counter');
      toast.info(`Bill ${b.billNumber} voided & stock restored`);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const heldBills = bills.filter((b) => b.status === 'HELD');

  return (
    <div className="stack">
      <div className="page-head no-print">
        <div>
          <h1>{t('pos.title')}</h1>
          <p className="subtle">Shortcuts: <code>F2</code> Search · <code>F8</code> {t('pos.hold')} · <code>F9</code> {t('pos.completePrint')}</p>
        </div>
        <div className="row">
          {loadingShift ? (
            <span className="subtle">Checking shift...</span>
          ) : shift ? (
            <>
              <span className="badge success">
                <span className="dot" /> Shift #{shift.id} Open · Drawer {formatINR(shift.expectedCash ?? shift.openingCash)}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setActualCash(String(shift.expectedCash ?? shift.openingCash));
                  setShiftModal('close');
                }}
              >
                {t('pos.closeShift')}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-accent" onClick={() => setShiftModal('open')}>
              <i className="fas fa-cash-register" /> {t('pos.openShift')}
            </button>
          )}
        </div>
      </div>

      {heldBills.length > 0 && (
        <div className="card no-print" style={{ padding: '10px 16px' }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <strong className="subtle">Held Bills:</strong>
            {heldBills.map((hb) => (
              <button key={hb.id} type="button" className="btn btn-outline btn-sm" onClick={() => recallHeldBill(hb)}>
                {hb.billNumber} ({hb.items.length} items · {formatINR(hb.totalAmount)})
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="layout-summary no-print">
        {/* Left: Catalog & Recent Bills */}
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h3>Scan Barcode / Search Product</h3>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${catalogView === 'tiles' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setCatalogView('tiles')}
                >
                  <i className="fas fa-grip" /> {t('pos.photoTiles')}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${catalogView === 'list' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setCatalogView('list')}
                >
                  <i className="fas fa-list" /> {t('pos.listView')}
                </button>
                <span className="subtle">[F2]</span>
              </div>
            </div>
            <div className="card-body stack">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (results.length > 0) {
                    addProduct(results[0]);
                    setQuery('');
                  }
                }}
              >
                <input
                  ref={searchRef}
                  className="input"
                  placeholder="Scan barcode, enter SKU, or type product name + Enter..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </form>

              {catalogView === 'tiles' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))', gap: 10 }}>
                  {results.map((p) => {
                    const out = (p.availableStock ?? 0) <= 0;
                    const displayPrice = computeEffectiveRate(p, 1, 'BASE');
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={out}
                        onClick={() => addProduct(p)}
                        className="card"
                        style={{
                          padding: 10,
                          textAlign: 'left',
                          cursor: out ? 'not-allowed' : 'pointer',
                          opacity: out ? 0.55 : 1,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          border: '1px solid var(--border)',
                          background: '#fff',
                        }}
                      >
                        <div style={{ position: 'relative', width: '100%', height: 88, borderRadius: 'var(--radius-sm)', overflow: 'hidden', background: '#f8fafc' }}>
                          <ProductImage
                            src={p.imageUrl}
                            alt={p.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                          <span
                            className={`badge ${out ? 'danger' : 'success'}`}
                            style={{ position: 'absolute', top: 4, right: 4, fontSize: '0.7rem' }}
                          >
                            {p.availableStock ?? 0}
                          </span>
                        </div>
                        <div className="strong" style={{ fontSize: '0.86rem', lineHeight: 1.25 }}>{p.name}</div>
                        <div className="spread" style={{ marginTop: 'auto', fontSize: '0.84rem' }}>
                          <strong style={{ color: 'var(--navy-900)' }}>{formatINR(displayPrice)}</strong>
                          {p.wholesalePrice != null && selectedCustomer?.role !== 'B2B_BUYER' && (
                            <span className="subtle" style={{ fontSize: '0.72rem' }}>W: {formatINR(p.wholesalePrice)}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Product</th><th>SKU / Barcode</th><th>Stock</th><th>Price</th><th /></tr>
                    </thead>
                    <tbody>
                      {results.map((p) => (
                        <tr key={p.id}>
                          <td><strong>{p.name}</strong></td>
                          <td className="subtle">{p.sku || '—'} {p.barcode ? `/ ${p.barcode}` : ''}</td>
                          <td>
                            <span className={`badge ${(p.availableStock ?? 0) > 0 ? 'success' : 'danger'}`}>
                              {p.availableStock ?? 0}
                            </span>
                          </td>
                          <td>{formatINR(computeEffectiveRate(p, 1, 'BASE'))}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={(p.availableStock ?? 0) <= 0}
                              onClick={() => addProduct(p)}
                            >
                              + Add
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <section className="card table-wrap">
            <div className="card-head"><h3>Recent POS Bills</h3></div>
            <table className="table">
              <thead>
                <tr><th>Bill No.</th><th>Customer</th><th>Status</th><th>Total</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {bills.slice(0, 10).map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.billNumber}</strong></td>
                    <td>{b.customerName || 'Walk-in'}</td>
                    <td>
                      <span className={`badge ${b.status === 'COMPLETED' ? 'success' : b.status === 'HELD' ? 'warning' : 'danger'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td>{formatINR(b.totalAmount)}</td>
                    <td>
                      <div className="row">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptBill(b)}>Print</button>
                        {(b.status === 'COMPLETED' || b.status === 'HELD') && (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => startEditBill(b)}>Edit</button>
                        )}
                        {b.status === 'COMPLETED' && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => voidBill(b)}>Void</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        {/* Right: Active Bill & Split Tender */}
        <aside className="card sticky">
          <div className="card-head">
            <h3>
              {editingBillNumber
                ? `Editing ${editingBillNumber}`
                : heldBillId
                  ? `Resumed Bill #${heldBillId}`
                  : 'Current Bill'}
            </h3>
            {lines.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearBill}>Clear</button>
            )}
          </div>
          <div className="card-body stack">
            {/* Sale Type: Walk-in Cash Sale vs Shop / Regular Profile */}
            <div className="stack" style={{ gap: 8, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm grow ${customerMode === 'walkin' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => {
                    setCustomerMode('walkin');
                    selectCustomerProfile(null, 'walkin');
                  }}
                >
                  {t('pos.walkin')}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm grow ${customerMode === 'profile' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => {
                    setCustomerMode('profile');
                    setLines((prev) =>
                      prev.map((l) => ({
                        ...l,
                        unitPrice: computeEffectiveRate(l.product, l.qty, l.unitMode ?? 'BASE', selectedCustomer, 'profile'),
                      })),
                    );
                  }}
                >
                  {t('pos.wholesale')}
                </button>
                <button type="button" className="btn btn-accent btn-sm" onClick={() => setCustModalOpen(true)}>
                  + New
                </button>
              </div>

              {customerMode === 'profile' && (
                selectedCustomer ? (
                  <div className="spread" style={{ background: 'var(--blue-50)', padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--blue-500)' }}>
                    <div>
                      <div className="strong">
                        {selectedCustomer.businessName || selectedCustomer.name}{' '}
                        <span className="badge info">{selectedCustomer.role === 'B2B_BUYER' ? 'Wholesale' : 'Regular'}</span>
                      </div>
                      <div className="subtle">
                        {selectedCustomer.phone}{selectedCustomer.gstin ? ` · GSTIN ${selectedCustomer.gstin}` : ''} · Khata Avail: {formatINR(selectedCustomer.availableCredit)}
                      </div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => selectCustomerProfile(null)}>Change</button>
                  </div>
                ) : (
                  <div className="stack" style={{ gap: 6 }}>
                    <input
                      className="input"
                      placeholder="Search shop name, owner, or mobile..."
                      value={custQuery}
                      onChange={(e) => setCustQuery(e.target.value)}
                    />
                    {custResults.length > 0 && (
                      <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                        {custResults.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className="spread"
                            style={{ width: '100%', padding: '7px 10px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
                            onClick={() => selectCustomerProfile(c)}
                          >
                            <span>
                              <strong>{c.businessName || c.name}</strong>{' '}
                              <span className="subtle">({c.phone || 'no phone'})</span>
                            </span>
                            <span className="badge info">{c.role === 'B2B_BUYER' ? 'Wholesale' : 'Small Shop'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>

            {lines.length === 0 ? (
              <p className="muted">Scan or add products from the left to start billing.</p>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {lines.map((l) => (
                  <div key={l.product.id} className="stack" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8, gap: 6 }}>
                    <div className="spread" style={{ gap: 8 }}>
                      <div className="strong">{l.product.name}</div>
                      <strong style={{ whiteSpace: 'nowrap' }}>{formatINR(l.unitPrice * l.qty)}</strong>
                    </div>
                    <div className="row wrap" style={{ gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
                        <span className="subtle">Rate ₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="input"
                          style={{ width: 72, minHeight: 28, padding: '2px 6px', fontSize: '0.85rem' }}
                          value={l.unitPrice}
                          onChange={(e) => updateLinePrice(l.product.id, Number(e.target.value))}
                        />
                        {l.product.wholesalePrice != null && (
                          <span
                            className={
                              l.unitPrice <= l.product.wholesalePrice * (l.unitMode === 'SECONDARY' ? (l.product.conversionFactor ?? 1) : 1)
                                ? 'badge success'
                                : 'subtle'
                            }
                            style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                          >
                            {(l.product.minB2bQty ?? 1) > 1 &&
                            l.qty * (l.unitMode === 'SECONDARY' ? (l.product.conversionFactor ?? 1) : 1) >= (l.product.minB2bQty ?? 1)
                              ? `Bulk ${l.product.minB2bQty}+: ${formatINR(l.product.wholesalePrice)}/pc`
                              : `W: ${formatINR(l.product.wholesalePrice)}`}
                          </span>
                        )}
                        {l.product.secondaryUnit && (l.product.conversionFactor ?? 1) > 1 && (
                          <select
                            className="input"
                            style={{ width: 'auto', minHeight: 28, padding: '2px 6px', fontSize: '0.8rem' }}
                            value={l.unitMode ?? 'BASE'}
                            onChange={(e) => {
                              const nextMode = e.target.value as 'BASE' | 'SECONDARY';
                              setLines((prev) =>
                                prev.map((x) =>
                                  x.product.id === l.product.id
                                    ? {
                                        ...x,
                                        unitMode: nextMode,
                                        unitPrice: computeEffectiveRate(x.product, x.qty, nextMode),
                                      }
                                    : x,
                                ),
                              );
                            }}
                          >
                            <option value="BASE">{l.product.unit || 'PCS'}</option>
                            <option value="SECONDARY">{l.product.secondaryUnit} (×{l.product.conversionFactor})</option>
                          </select>
                        )}
                      </div>
                      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => updateQty(l.product.id, -1)}>-</button>
                        <strong style={{ minWidth: 22, textAlign: 'center' }}>{l.qty}</strong>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => updateQty(l.product.id, 1)}>+</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {customerMode === 'walkin' && (
              <div className="form-grid" style={{ gap: 8 }}>
                <input className="input" placeholder="Customer Name (optional)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                <input className="input" placeholder="Phone (optional)" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                <input className="input span-2" placeholder="Buyer GSTIN (optional)" maxLength={15} value={buyerGstin} onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())} />
              </div>
            )}

            <div className="row" style={{ gap: 6 }}>
              <input className="input" placeholder="Coupon code" value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} />
              <button type="button" className="btn btn-outline btn-sm" onClick={applyCoupon}>Apply</button>
            </div>

            <div className="price-rows" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div className="spread"><span className="muted">Subtotal</span><span>{formatINR(grossSubtotal)}</span></div>
              {couponDiscount > 0 && (
                <div className="spread" style={{ color: 'var(--success)' }}><span>Discount ({appliedCoupon})</span><span>−{formatINR(couponDiscount)}</span></div>
              )}
              <div className="spread price-total"><span>{t('pos.total')}</span><span>{formatINR(netPayable)}</span></div>
            </div>

            {/* Split Tender Payments */}
            <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div className="spread">
                <strong className="subtle">Payments</strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setPayments((p) => [...p, { method: 'UPI', amount: String(Math.max(0, balanceDue)), referenceNo: '' }])}
                >
                  + Split
                </button>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm grow"
                  onClick={() => {
                    setAutoFullSettle(true);
                    setPayments([{ method: 'CASH', amount: netPayable > 0 ? String(netPayable) : '', referenceNo: '' }]);
                  }}
                >
                  <i className="fas fa-money-bill-wave" /> {t('pos.cash100')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm grow"
                  onClick={() => {
                    setAutoFullSettle(true);
                    setPayments([{ method: 'UPI', amount: netPayable > 0 ? String(netPayable) : '', referenceNo: '' }]);
                  }}
                >
                  <i className="fas fa-qrcode" /> {t('pos.upi100')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm grow"
                  onClick={openCollectBaakiModal}
                >
                  <i className="fas fa-hand-holding-dollar" /> {t('pos.collectBaaki')}
                </button>
              </div>
              {payments.map((p, idx) => (
                <div key={idx} className="row" style={{ gap: 6 }}>
                  <select
                    className="input"
                    value={p.method}
                    onChange={(e) => {
                      const next = [...payments];
                      next[idx] = { ...next[idx], method: e.target.value as TenderLine['method'] };
                      setPayments(next);
                    }}
                    style={{ width: 120 }}
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">CARD</option>
                    <option value="KHATA_CREDIT">KHATA</option>
                  </select>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={String(netPayable)}
                    value={p.amount}
                    onChange={(e) => {
                      setAutoFullSettle(false);
                      const next = [...payments];
                      next[idx] = { ...next[idx], amount: e.target.value };
                      setPayments(next);
                    }}
                  />
                  {idx === 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setAutoFullSettle(true);
                        const next = [...payments];
                        next[0] = { ...next[0], amount: String(netPayable) };
                        setPayments(next);
                      }}
                    >
                      100%
                    </button>
                  )}
                </div>
              ))}
              {lines.length > 0 && (
                <div className="stack" style={{ gap: 4 }}>
                  <div className="spread subtle">
                    <span>{t('pos.paid')}</span>
                    <strong>{formatINR(totalPaid)}</strong>
                  </div>
                  <div className="spread subtle">
                    <span>
                      {balanceDue > 0.01
                        ? t('pos.remainingBaaki')
                        : balanceDue < -0.01
                          ? 'Change Due'
                          : '100% Settled'}
                    </span>
                    <strong style={{ color: balanceDue > 0.01 ? 'var(--danger)' : 'var(--success)' }}>
                      {balanceDue === 0 ? '₹0' : formatINR(Math.abs(balanceDue))}
                    </strong>
                  </div>
                </div>
              )}
            </div>

            {!shift && !loadingShift && (
              <div
                className="spread"
                style={{
                  background: '#fffbeb',
                  border: '1px solid #f59e0b',
                  borderRadius: 'var(--radius)',
                  padding: '8px 10px',
                  fontSize: '0.84rem',
                }}
              >
                <span>Shift is closed. Open a shift to bill.</span>
                <button type="button" className="btn btn-accent btn-sm" onClick={() => setShiftModal('open')}>
                  Open Shift
                </button>
              </div>
            )}

            <div className="row" style={{ gap: 8 }}>
              {!editingBillId && (
                <button
                  type="button"
                  className="btn btn-outline grow"
                  disabled={lines.length === 0 || submitting}
                  onClick={() => submitBill(true)}
                >
                  {t('pos.hold')} [F8]
                </button>
              )}
              <button
                type="button"
                className="btn btn-accent grow"
                disabled={lines.length === 0 || submitting}
                onClick={() => submitBill(false)}
              >
                {submitting ? '...' : editingBillId ? 'Update & Print' : `${t('pos.completePrint')} [F9]`}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Shift Open / Close Modal */}
      {shiftModal && (
        <div className="backdrop no-print" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={shiftModal === 'open' ? handleOpenShift : handleCloseShift}>
            <div className="card-head">
              <h2>{shiftModal === 'open' ? 'Open POS Shift' : `Close Shift #${shift?.id}`}</h2>
              <button type="button" className="icon-btn" onClick={() => setShiftModal(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              {shiftModal === 'open' ? (
                <div className="field">
                  <label>Opening Drawer Cash (INR)</label>
                  <input className="input" type="number" step="0.01" min="0" required value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} />
                </div>
              ) : (
                <>
                  <div className="spread">
                    <span className="muted">Expected Drawer Cash</span>
                    <strong>{formatINR(shift?.expectedCash ?? shift?.openingCash ?? 0)}</strong>
                  </div>
                  <div className="field">
                    <label>Actual Counted Cash (INR)</label>
                    <input className="input" type="number" step="0.01" min="0" required value={actualCash} onChange={(e) => setActualCash(e.target.value)} />
                  </div>
                </>
              )}
              <div className="field">
                <label>Notes (optional)</label>
                <input className="input" value={shiftNotes} onChange={(e) => setShiftNotes(e.target.value)} />
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShiftModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent">{shiftModal === 'open' ? 'Open Shift' : 'Close Shift'}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* New Shop / Customer Profile Modal */}
      {custModalOpen && (
        <div className="backdrop no-print" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={handleCreateCustomer}>
            <div className="card-head">
              <h2>New Shop / Customer Profile</h2>
              <button type="button" className="icon-btn" onClick={() => setCustModalOpen(false)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field span-2">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={custForm.isWholesale}
                    onChange={(e) => setCustForm({ ...custForm, isWholesale: e.target.checked })}
                  />
                  Wholesale / GST-Registered Shop (uses wholesale prices &amp; requires GSTIN)
                </label>
              </div>
              <div className="field">
                <label>Shop Name</label>
                <input className="input" placeholder="e.g. Sri Sai Kirana" value={custForm.businessName} onChange={(e) => setCustForm({ ...custForm, businessName: e.target.value })} />
              </div>
              <div className="field">
                <label>Owner / Contact Name *</label>
                <input className="input" required placeholder="e.g. Ramesh" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label>Mobile Number *</label>
                <input className="input" required placeholder="e.g. 9849012345" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Email (optional)</label>
                <input className="input" type="email" placeholder="Optional" value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} />
              </div>
              <div className="field">
                <label>GSTIN {custForm.isWholesale ? '*' : '(optional)'}</label>
                <input
                  className="input"
                  maxLength={15}
                  required={custForm.isWholesale}
                  placeholder={custForm.isWholesale ? 'Required 15-char GSTIN' : 'Optional for small shops'}
                  value={custForm.gstin}
                  onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="field">
                <label>State Code</label>
                <input className="input" maxLength={2} value={custForm.stateCode} onChange={(e) => setCustForm({ ...custForm, stateCode: e.target.value })} />
              </div>
              <div className="field">
                <label>Khata Credit Limit (INR)</label>
                <input className="input" type="number" min="0" value={custForm.creditLimit} onChange={(e) => setCustForm({ ...custForm, creditLimit: e.target.value })} />
              </div>
              <div className="field span-2">
                <label>Address (optional)</label>
                <input className="input" placeholder="Shop address" value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} />
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCustModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={savingCust}>
                  {savingCust && <span className="spinner" />} Save Profile
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Printable 80mm Thermal / A4 Receipt Modal */}
      {receiptBill && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className={`modal ${receiptMode === 'thermal' ? 'thermal-sheet' : 'a4-sheet'}`} style={{ maxWidth: receiptMode === 'thermal' ? 340 : 720 }}>
            <div className="card-head no-print wrap">
              <h3>{receiptMode === 'thermal' ? '80mm Thermal Receipt' : 'A4 Tax Invoice'}</h3>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${receiptMode === 'thermal' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setReceiptMode('thermal')}
                >
                  80mm Thermal
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${receiptMode === 'a4' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setReceiptMode('a4')}
                >
                  A4 Invoice
                </button>
                <button type="button" className="btn btn-accent btn-sm" onClick={() => window.print()}>
                  <i className="fas fa-print" /> Print
                </button>
                <a
                  href={buildWhatsAppUrl(receiptBill)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ background: '#25D366', color: '#fff', textDecoration: 'none' }}
                >
                  <i className="fab fa-whatsapp" /> {t('pos.shareWhatsapp')}
                </a>
                <button type="button" className="icon-btn" onClick={() => setReceiptBill(null)}>
                  <i className="fas fa-xmark" />
                </button>
              </div>
            </div>

            {receiptMode === 'thermal' ? (
              <div className="card-body stack" style={{ fontFamily: 'monospace', fontSize: '0.82rem', gap: 6 }}>
                <div style={{ textAlign: 'center' }}>
                  <strong style={{ fontSize: '1rem' }}>{settings?.storeName || 'SHOPZONE'}</strong>
                  {settings?.tagline && <div>{settings.tagline}</div>}
                  {settings?.address && <div>{settings.address}</div>}
                  {settings?.phone && <div>Ph: {settings.phone}</div>}
                  {settings?.gstin && <div>GSTIN: {settings.gstin}</div>}
                  <div style={{ marginTop: 4 }}>--------------------------------</div>
                  <strong>TAX INVOICE: {receiptBill.billNumber}</strong>
                  <div>{new Date(receiptBill.createdAt).toLocaleString()}</div>
                  {receiptBill.customerName && <div>To: {receiptBill.customerName}</div>}
                  {receiptBill.customerPhone && <div>Ph: {receiptBill.customerPhone}</div>}
                  {receiptBill.buyerGstin && <div>Buyer GSTIN: {receiptBill.buyerGstin}</div>}
                </div>
                <div>--------------------------------</div>
                {receiptBill.items.map((item) => (
                  <div key={item.id}>
                    <div className="spread">
                      <span>{item.productName}</span>
                      <span>{formatINR(item.lineTotal)}</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>
                      {item.qty} × {formatINR(item.unitPrice)}
                      {item.hsnCode ? ` · HSN ${item.hsnCode}` : ''}
                      {item.gstRate > 0 ? ` · GST ${item.gstRate}%` : ''}
                    </div>
                  </div>
                ))}
                <div>--------------------------------</div>
                <div className="spread"><span>Taxable</span><span>{formatINR(receiptBill.subtotal)}</span></div>
                {receiptBill.discountAmount > 0 && (
                  <div className="spread"><span>Discount</span><span>−{formatINR(receiptBill.discountAmount)}</span></div>
                )}
                {receiptBill.cgstAmount > 0 && <div className="spread"><span>CGST</span><span>{formatINR(receiptBill.cgstAmount)}</span></div>}
                {receiptBill.sgstAmount > 0 && <div className="spread"><span>SGST</span><span>{formatINR(receiptBill.sgstAmount)}</span></div>}
                {receiptBill.igstAmount > 0 && <div className="spread"><span>IGST</span><span>{formatINR(receiptBill.igstAmount)}</span></div>}
                <div className="spread" style={{ fontSize: '0.95rem' }}>
                  <strong>TOTAL</strong><strong>{formatINR(receiptBill.totalAmount)}</strong>
                </div>
                <div>--------------------------------</div>
                {receiptBill.payments.map((p) => (
                  <div key={p.id} className="spread">
                    <span>{p.method === 'KHATA_CREDIT' ? 'Baaki (Khata)' : `Paid (${p.method})`}</span>
                    <span>{formatINR(p.amount)}</span>
                  </div>
                ))}
                {(receiptBill.dueAmount ?? 0) > 0 && (
                  <div className="spread"><strong>BAAKI DUE</strong><strong>{formatINR(receiptBill.dueAmount ?? 0)}</strong></div>
                )}
                {settings?.upiId && <div style={{ textAlign: 'center', marginTop: 4 }}>UPI: {settings.upiId}</div>}
                {settings?.footerNote && (
                  <div style={{ textAlign: 'center', marginTop: 4, fontSize: '0.75rem' }}>{settings.footerNote}</div>
                )}
              </div>
            ) : (
              <div className="card-body stack" style={{ gap: 12 }}>
                <div className="spread" style={{ borderBottom: '2px solid var(--border-strong)', paddingBottom: 10 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{settings?.legalName || settings?.storeName || 'ShopZone'}</h2>
                    {settings?.address && <div className="subtle">{settings.address}</div>}
                    <div className="subtle">
                      {settings?.phone ? `Ph: ${settings.phone}` : ''} {settings?.gstin ? `· GSTIN: ${settings.gstin}` : ''}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong>TAX INVOICE</strong>
                    <div>{receiptBill.billNumber}</div>
                    <div className="subtle">{new Date(receiptBill.createdAt).toLocaleString()}</div>
                  </div>
                </div>
                {(receiptBill.customerName || receiptBill.buyerGstin) && (
                  <div style={{ fontSize: '0.9rem' }}>
                    <strong>Billed To:</strong> {receiptBill.customerName || 'Walk-in'}{' '}
                    {receiptBill.customerPhone ? `(${receiptBill.customerPhone})` : ''}{' '}
                    {receiptBill.buyerGstin ? `· GSTIN: ${receiptBill.buyerGstin}` : ''}
                  </div>
                )}
                <table className="table">
                  <thead>
                    <tr><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST</th><th>Total</th></tr>
                  </thead>
                  <tbody>
                    {receiptBill.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.productName}</td>
                        <td>{item.hsnCode || '—'}</td>
                        <td>{item.qty}</td>
                        <td>{formatINR(item.unitPrice)}</td>
                        <td>{item.gstRate}%</td>
                        <td><strong>{formatINR(item.lineTotal)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="spread" style={{ alignItems: 'flex-start' }}>
                  <div className="subtle" style={{ fontSize: '0.85rem' }}>
                    {settings?.upiId && <div>UPI ID: {settings.upiId}</div>}
                    {settings?.footerNote && <div>{settings.footerNote}</div>}
                  </div>
                  <div className="price-rows" style={{ minWidth: 240 }}>
                    <div className="spread"><span>Taxable</span><span>{formatINR(receiptBill.subtotal)}</span></div>
                    {receiptBill.cgstAmount > 0 && <div className="spread"><span>CGST</span><span>{formatINR(receiptBill.cgstAmount)}</span></div>}
                    {receiptBill.sgstAmount > 0 && <div className="spread"><span>SGST</span><span>{formatINR(receiptBill.sgstAmount)}</span></div>}
                    {receiptBill.igstAmount > 0 && <div className="spread"><span>IGST</span><span>{formatINR(receiptBill.igstAmount)}</span></div>}
                    <div className="spread price-total"><span>Grand Total</span><span>{formatINR(receiptBill.totalAmount)}</span></div>
                    {(receiptBill.paidAmount ?? 0) > 0 && (
                      <div className="spread"><span>Settled Now</span><span>{formatINR(receiptBill.paidAmount ?? 0)}</span></div>
                    )}
                    {(receiptBill.dueAmount ?? 0) > 0 && (
                      <div className="spread" style={{ color: 'var(--danger)' }}>
                        <strong>Baaki (Khata)</strong><strong>{formatINR(receiptBill.dueAmount ?? 0)}</strong>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collect Baaki (Quick Khata Repayment) Modal */}
      {baakiModalOpen && (
        <div className="backdrop no-print" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={handleCollectBaaki}>
            <div className="card-head">
              <h2>{t('pos.collectBaaki')}</h2>
              <button type="button" className="icon-btn" onClick={() => setBaakiModalOpen(false)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack">
              {baakiCustomer ? (
                <div className="spread" style={{ background: 'var(--blue-50)', padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--blue-500)' }}>
                  <div>
                    <div className="strong">{baakiCustomer.businessName || baakiCustomer.name}</div>
                    <div className="subtle">
                      {baakiCustomer.phone || 'No phone'} · Current Baaki: <strong>{formatINR(baakiCustomer.currentBalance)}</strong>
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBaakiCustomer(null)}>Change</button>
                </div>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  <input
                    className="input"
                    placeholder="Search shop name, owner, or mobile..."
                    value={baakiQuery}
                    onChange={(e) => setBaakiQuery(e.target.value)}
                  />
                  {baakiResults.length > 0 && (
                    <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                      {baakiResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="spread"
                          style={{ width: '100%', padding: '8px 10px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
                          onClick={() => {
                            setBaakiCustomer(c);
                            setBaakiAmount(c.currentBalance > 0 ? String(c.currentBalance) : '');
                          }}
                        >
                          <span>
                            <strong>{c.businessName || c.name}</strong>{' '}
                            <span className="subtle">({c.phone || 'no phone'})</span>
                          </span>
                          <span className={`badge ${c.currentBalance > 0 ? 'danger' : 'success'}`}>
                            Baaki: {formatINR(c.currentBalance)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="form-grid">
                <div className="field">
                  <label>Amount Received (INR) *</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={baakiAmount}
                    onChange={(e) => setBaakiAmount(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Payment Mode</label>
                  <select className="input" value={baakiMode} onChange={(e) => setBaakiMode(e.target.value as 'CASH' | 'UPI' | 'CARD')}>
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">CARD</option>
                  </select>
                </div>
                <div className="field span-2">
                  <label>Notes (optional)</label>
                  <input className="input" value={baakiNotes} onChange={(e) => setBaakiNotes(e.target.value)} />
                </div>
              </div>

              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setBaakiModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={savingBaaki || !baakiCustomer}>
                  {savingBaaki && <span className="spinner" />} Record Payment
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

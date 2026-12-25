import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type PosBill, type PosCustomerProfile, type PosShift, type Product } from '../core/models';
import { BillPanel } from './pos/BillPanel';
import { CatalogPanel } from './pos/CatalogPanel';
import { CollectBaakiModal } from './pos/CollectBaakiModal';
import { CustomerProfileModal } from './pos/CustomerProfileModal';
import { ExchangeModal } from './pos/ExchangeModal';
import { ReceiptModal, type ReceiptMode } from './pos/ReceiptModal';
import { RecentBillsModal, type BillsView } from './pos/RecentBillsModal';
import { ShiftModal, type ShiftForm } from './pos/ShiftModal';
import { usePosBill } from './pos/usePosBill';

/** The shop counter: the bill lives in `usePosBill`, each window in its own file under `pos/`; this page joins them. */
export function AdminPosPage() {
  const { admin } = useAuth();
  const { t } = useLang();
  const toast = useToast();
  const { can } = useSettings();
  const searchRef = useRef<HTMLInputElement>(null);
  const bill = usePosBill(`shopzone_pos_draft_${admin?.storeId ?? 1}_${admin?.email ?? 'staff'}`);
  const {
    lines,
    heldBillId,
    editingBillId,
    setCustomerMode,
    selectedCustomer,
    setSelectedCustomer,
    customerName,
    customerPhone,
    buyerGstin,
    setCouponDiscount,
    appliedCoupon,
    setOffers,
    payments,
    netPayable,
    totalPaid,
    quoteInput,
    selectCustomerProfile,
    clearBill,
    startEditBill,
    recallHeldBill,
  } = bill;

  const [shift, setShift] = useState<PosShift | null>(null);
  const [loadingShift, setLoadingShift] = useState(true);
  const [shiftModal, setShiftModal] = useState<'open' | 'close' | null>(null);
  const [shiftForm, setShiftForm] = useState<ShiftForm>({ openingCash: '1000', actualCash: '', notes: '' });
  const changeShiftForm = (patch: Partial<ShiftForm>) => setShiftForm((prev) => ({ ...prev, ...patch }));

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [bills, setBills] = useState<PosBill[]>([]);
  const [heldBills, setHeldBills] = useState<PosBill[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // The window with the bills: all of them, only the held ones, or closed.
  const [billsView, setBillsView] = useState<BillsView | null>(null);
  const [recentQuery, setRecentQuery] = useState('');
  const [receiptBill, setReceiptBill] = useState<PosBill | null>(null);
  const [receiptMode, setReceiptMode] = useState<ReceiptMode>('thermal');
  const [exchangeBill, setExchangeBill] = useState<PosBill | null>(null);
  const [baakiModalOpen, setBaakiModalOpen] = useState(false);
  // The customer window: a profile to edit, 'new' for an empty form, or closed.
  const [customerForm, setCustomerForm] = useState<PosCustomerProfile | 'new' | null>(null);

  async function refresh() {
    try {
      const [s, b, held, p] = await Promise.all([
        api.getCurrentPosShift(),
        api.getPosBills(),
        api.getPosBills('HELD'),
        api.getProducts(),
      ]);
      setShift(s);
      setBills(b);
      setHeldBills(held);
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

  // Changing a completed bill is its own permission; everything else here is ordinary billing.
  const mayBill = can(editingBillId ? 'posBill.update' : 'posBill.create');

  async function submitBill(hold: boolean) {
    if (!mayBill) return;
    if (!shift) {
      toast.info('Please open a POS shift first to hold or complete this bill');
      setShiftModal('open');
      return;
    }
    if (lines.length === 0) return;

    if (!hold) {
      // The total on screen must be the one the API will charge before any money is taken for it.
      try {
        const quote = await api.quotePosBill(quoteInput());
        if (quote.totalAmount !== netPayable) {
          setOffers(quote.lines);
          setCouponDiscount(quote.couponDiscount);
          toast.info(`The total is now ${formatINR(quote.totalAmount)}. Check it and press Complete again.`);
          return;
        }
      } catch (err) {
        toast.error(errorMessage(err));
        return;
      }
    }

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
    if (!hold && validPayments.some((p) => p.method === 'KHATA_CREDIT') && !selectedCustomer) {
      toast.error('Select a Shop / Customer profile to use Khata credit');
      return;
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

      const saved = editingBillId || (hold && heldBillId)
        ? await api.updatePosBill(editingBillId ?? heldBillId ?? 0, payload)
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

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    try {
      const s = await api.openPosShift({ openingCash: Number(shiftForm.openingCash || 0), notes: shiftForm.notes || undefined });
      setShift(s);
      setShiftModal(null);
      changeShiftForm({ notes: '' });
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
        actualCash: Number(shiftForm.actualCash || 0),
        notes: shiftForm.notes || undefined,
      });
      toast.info(`Shift #${closed.id} closed · Variance ${formatINR(closed.variance ?? 0)}`);
      setShift(null);
      setShiftModal(null);
      changeShiftForm({ actualCash: '', notes: '' });
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function voidBill(b: PosBill) {
    try {
      const held = b.status === 'HELD';
      await api.voidPosBill(b.id, held ? 'Held bill discarded at POS counter' : 'Voided at POS counter');
      // It may be the one on the screen right now, and that can no longer be completed.
      if (b.id === heldBillId) clearBill();
      toast.info(held ? `Held bill ${b.billNumber} discarded` : `Bill ${b.billNumber} voided & stock restored`);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="stack">
      <div className="page-head no-print">
        <div>
          <h1>{t('pos.title')}</h1>
          <p className="subtle">Shortcuts: <code>F2</code> Search · <code>F8</code> {t('pos.hold')} · <code>F9</code> {t('pos.completePrint')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setBillsView('all')}>
            <i className="fas fa-receipt" /> {t('pos.recentBills')}
          </button>
          {heldBills.length > 0 && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setBillsView('held')}>
              <i className="fas fa-pause" /> {t('pos.heldBills')} ({heldBills.length})
            </button>
          )}
          {loadingShift ? (
            <span className="subtle">Checking shift...</span>
          ) : shift ? (
            <>
              <span className="badge success">
                <span className="dot" /> Shift #{shift.id} Open · Drawer {formatINR(shift.expectedCash ?? shift.openingCash)}
              </span>
              {can('posBill.create') && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    changeShiftForm({ actualCash: String(shift.expectedCash ?? shift.openingCash) });
                    setShiftModal('close');
                  }}
                >
                  {t('pos.closeShift')}
                </button>
              )}
            </>
          ) : can('posBill.create') && (
            <button type="button" className="btn btn-accent" onClick={() => setShiftModal('open')}>
              <i className="fas fa-cash-register" /> {t('pos.openShift')}
            </button>
          )}
        </div>
      </div>

      <div className="layout-summary no-print">
        <CatalogPanel bill={bill} results={results} query={query} onQueryChange={setQuery} searchRef={searchRef} />
        <BillPanel
          bill={bill}
          mayBill={mayBill}
          shiftClosed={!shift && !loadingShift}
          submitting={submitting}
          onNewCustomer={() => setCustomerForm('new')}
          onEditCustomer={setCustomerForm}
          onCollectBaaki={() => setBaakiModalOpen(true)}
          onOpenShift={() => setShiftModal('open')}
          onSubmit={(hold) => void submitBill(hold)}
        />
      </div>

      {shiftModal && (
        <ShiftModal
          mode={shiftModal}
          shift={shift}
          form={shiftForm}
          onChange={changeShiftForm}
          onSubmit={shiftModal === 'open' ? handleOpenShift : handleCloseShift}
          onClose={() => setShiftModal(null)}
        />
      )}

      {customerForm && (
        <CustomerProfileModal
          editing={customerForm === 'new' ? null : customerForm}
          onClose={() => setCustomerForm(null)}
          onSaved={(saved) => {
            setCustomerForm(null);
            setCustomerMode('profile');
            selectCustomerProfile(saved);
          }}
        />
      )}

      {receiptBill && (
        <ReceiptModal
          bill={receiptBill}
          mode={receiptMode}
          onModeChange={setReceiptMode}
          onClose={() => setReceiptBill(null)}
        />
      )}

      {baakiModalOpen && (
        <CollectBaakiModal
          customer={selectedCustomer}
          onClose={() => setBaakiModalOpen(false)}
          onCollected={(customerId, currentBalance) => {
            if (selectedCustomer?.id === customerId) setSelectedCustomer({ ...selectedCustomer, currentBalance });
            setBaakiModalOpen(false);
          }}
        />
      )}

      {exchangeBill && (
        <ExchangeModal
          bill={exchangeBill}
          products={results}
          onClose={() => setExchangeBill(null)}
          onDone={(updated) => {
            setExchangeBill(null);
            setReceiptBill(updated);
            void refresh();
          }}
        />
      )}

      {billsView && (
        <RecentBillsModal
          bills={bills}
          heldBills={heldBills}
          view={billsView}
          onViewChange={setBillsView}
          query={recentQuery}
          onQueryChange={setRecentQuery}
          onClose={() => setBillsView(null)}
          onPrint={(b) => {
            setBillsView(null);
            setReceiptBill(b);
          }}
          onOpen={(b) => {
            setBillsView(null);
            void (b.status === 'HELD' ? recallHeldBill(b) : startEditBill(b));
          }}
          onExchange={(b) => {
            setBillsView(null);
            setExchangeBill(b);
          }}
          onVoid={(b) => void voidBill(b)}
        />
      )}
    </div>
  );
}

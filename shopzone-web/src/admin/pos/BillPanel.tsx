import { useLang } from '../../context/LanguageContext';
import { formatINR, type PosCustomerProfile } from '../../core/models';
import { BillLines } from './BillLines';
import { CustomerPicker } from './CustomerPicker';
import { PaymentLines } from './PaymentLines';
import type { PosBillState } from './usePosBill';

interface Props {
  bill: PosBillState;
  /** Whether this person may save the bill; without it they can only look up prices. */
  mayBill: boolean;
  /** True once it is known that no shift is open. */
  shiftClosed: boolean;
  submitting: boolean;
  onNewCustomer: () => void;
  onEditCustomer: (customer: PosCustomerProfile) => void;
  onCollectBaaki: () => void;
  onOpenShift: () => void;
  onSubmit: (hold: boolean) => void;
}

/** The current bill: customer, items, coupon, totals, payments and the hold and complete buttons. */
export function BillPanel({
  bill,
  mayBill,
  shiftClosed,
  submitting,
  onNewCustomer,
  onEditCustomer,
  onCollectBaaki,
  onOpenShift,
  onSubmit,
}: Props) {
  const { t } = useLang();
  const {
    lines,
    heldBillId,
    editingBillId,
    editingBillNumber,
    customerMode,
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    buyerGstin,
    setBuyerGstin,
    couponCode,
    setCouponCode,
    couponDiscount,
    appliedCoupon,
    taxableSubtotal,
    totalTax,
    netPayable,
    clearBill,
    applyCoupon,
  } = bill;

  return (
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
        <CustomerPicker bill={bill} onNew={onNewCustomer} onEdit={onEditCustomer} />
        <BillLines bill={bill} />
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
          <div className="spread"><span className="muted">Taxable</span><span>{formatINR(taxableSubtotal)}</span></div>
          {totalTax > 0 && (
            <div className="spread"><span className="muted">GST</span><span>{formatINR(totalTax)}</span></div>
          )}
          {couponDiscount > 0 && (
            <div className="spread" style={{ color: 'var(--success)' }}><span>Discount ({appliedCoupon})</span><span>−{formatINR(couponDiscount)}</span></div>
          )}
          <div className="spread price-total"><span>{t('pos.total')}</span><span>{formatINR(netPayable)}</span></div>
        </div>
        <PaymentLines bill={bill} onCollectBaaki={onCollectBaaki} />
        {mayBill && shiftClosed && (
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
            <button type="button" className="btn btn-accent btn-sm" onClick={onOpenShift}>
              Open Shift
            </button>
          </div>
        )}
        {!mayBill && <p className="subtle">Your role does not allow saving bills.</p>}
        <div className="row" style={{ gap: 8 }}>
          {!editingBillId && (
            <button
              type="button"
              className="btn btn-outline grow"
              disabled={!mayBill || lines.length === 0 || submitting}
              onClick={() => onSubmit(true)}
            >
              {t('pos.hold')} [F8]
            </button>
          )}
          <button
            type="button"
            className="btn btn-accent grow"
            disabled={!mayBill || lines.length === 0 || submitting}
            onClick={() => onSubmit(false)}
          >
            {submitting ? '...' : editingBillId ? 'Update & Print' : `${t('pos.completePrint')} [F9]`}
          </button>
        </div>
      </div>
    </aside>
  );
}

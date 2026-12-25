import { useLang } from '../../context/LanguageContext';
import { useSettings } from '../../context/SettingsContext';
import { formatINR } from '../../core/models';
import type { TenderLine } from './types';
import type { PosBillState } from './usePosBill';

/** How the bill is paid, split over several methods if needed, and what is left for khata or change. */
export function PaymentLines({ bill, onCollectBaaki }: { bill: PosBillState; onCollectBaaki: () => void }) {
  const { t } = useLang();
  const { can } = useSettings();
  const {
    lines,
    setAutoFullSettle,
    selectedCustomer,
    payments,
    setPayments,
    netPayable,
    totalPaid,
    balanceDue,
  } = bill;

  return (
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
        {can('khataReceipt.create') && (
          <button type="button" className="btn btn-primary btn-sm grow" onClick={onCollectBaaki}>
            <i className="fas fa-hand-holding-dollar" /> {t('pos.collectBaaki')}
          </button>
        )}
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
            {selectedCustomer && <option value="KHATA_CREDIT">KHATA</option>}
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
  );
}

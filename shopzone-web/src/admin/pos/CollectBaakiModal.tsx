import { useEffect, useState } from 'react';
import { useLang } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../core/api';
import { errorMessage, formatINR, type PosCustomerProfile } from '../../core/models';

interface Props {
  /** The customer already on the bill, if any; the cashier can pick another. */
  customer: PosCustomerProfile | null;
  onClose: () => void;
  onCollected: (customerId: number, newBalance: number) => void;
}

/** Takes money against a customer's khata without making a bill. */
export function CollectBaakiModal({ customer, onClose, onCollected }: Props) {
  const { t } = useLang();
  const toast = useToast();
  const [baakiCustomer, setBaakiCustomer] = useState<PosCustomerProfile | null>(customer);
  const [baakiQuery, setBaakiQuery] = useState('');
  const [baakiResults, setBaakiResults] = useState<PosCustomerProfile[]>([]);
  const [baakiAmount, setBaakiAmount] = useState(customer && customer.currentBalance > 0 ? String(customer.currentBalance) : '');
  const [baakiMode, setBaakiMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [baakiNotes, setBaakiNotes] = useState('Baaki collected at POS counter');
  const [savingBaaki, setSavingBaaki] = useState(false);

  useEffect(() => {
    if (baakiCustomer) return;
    const timer = setTimeout(async () => {
      try {
        const list = await api.searchPosCustomers(baakiQuery.trim());
        setBaakiResults(list);
      } catch {
        // ignore transient search errors
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [baakiQuery, baakiCustomer]);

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
    const pendingBaaki = Math.max(0, baakiCustomer.currentBalance);
    if (pendingBaaki <= 0) {
      toast.error(`${baakiCustomer.businessName || baakiCustomer.name} has no pending Baaki to collect`);
      return;
    }
    const creditToKhata = Math.min(amt, pendingBaaki);
    const changeToReturn = Math.round(Math.max(0, amt - pendingBaaki) * 100) / 100;
    setSavingBaaki(true);
    try {
      const res = await api.recordKhataReceipt(baakiCustomer.id, {
        amount: creditToKhata,
        paymentMode: baakiMode,
        notes:
          changeToReturn > 0
            ? `${baakiNotes.trim() || 'POS Baaki collection'} (Tendered ${formatINR(amt)}, Change ${formatINR(changeToReturn)})`
            : baakiNotes.trim() || 'POS Baaki collection',
      });
      toast.success(
        changeToReturn > 0
          ? `Settled ${formatINR(creditToKhata)} Baaki · Return ${formatINR(changeToReturn)} change`
          : `Collected ${formatINR(creditToKhata)} from ${baakiCustomer.businessName || baakiCustomer.name}`,
      );
      onCollected(baakiCustomer.id, res.user.currentBalance);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingBaaki(false);
    }
  }

  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true">
      <form className="modal" onSubmit={handleCollectBaaki}>
        <div className="card-head">
          <h2>{t('pos.collectBaaki')}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>
        <div className="card-body stack">
          {baakiCustomer ? (
            <div className="spread" style={{ background: 'var(--blue-50)', padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--blue-500)' }}>
              <div>
                <div className="strong">{baakiCustomer.businessName || baakiCustomer.name}</div>
                <div className="subtle">
                  {baakiCustomer.phone || 'No phone'} · Current Balance: <strong>{formatINR(baakiCustomer.currentBalance)}</strong>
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
                        Balance: {formatINR(c.currentBalance)}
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
          {baakiCustomer && Number(baakiAmount) > 0 && (
            <div
              className="spread"
              style={{
                padding: '8px 12px',
                borderRadius: 'var(--radius)',
                background: Number(baakiAmount) > Math.max(0, baakiCustomer.currentBalance) ? '#ecfdf5' : '#f8fafc',
                border: '1px solid var(--border)',
              }}
            >
              <span>
                {Number(baakiAmount) > Math.max(0, baakiCustomer.currentBalance)
                  ? 'Extra Money (Change to Return)'
                  : 'Remaining Balance After Payment'}
              </span>
              <strong
                style={{
                  color:
                    Number(baakiAmount) > Math.max(0, baakiCustomer.currentBalance)
                      ? 'var(--success)'
                      : 'var(--danger)',
                }}
              >
                {Number(baakiAmount) > Math.max(0, baakiCustomer.currentBalance)
                  ? formatINR(Number(baakiAmount) - Math.max(0, baakiCustomer.currentBalance))
                  : formatINR(Math.max(0, baakiCustomer.currentBalance - Number(baakiAmount)))}
              </strong>
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-accent" disabled={savingBaaki || !baakiCustomer}>
              {savingBaaki && <span className="spinner" />} Record Payment
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { StockBadge } from '../../components/StockBadge';
import { useToast } from '../../context/ToastContext';
import { api } from '../../core/api';
import { errorMessage, formatINR, type PosBill, type PosCustomerProfile, type PosQuote, type Product } from '../../core/models';
import { billTotals, effectiveRate } from './billing';
import type { CartLine } from './types';

interface Props {
  bill: PosBill;
  /** Products currently listed on the counter screen; the replacement search looks through these. */
  products: Product[];
  onClose: () => void;
  onDone: (bill: PosBill) => void;
}

/** Takes items of a completed bill back and optionally sells others on the same bill. */
export function ExchangeModal({ bill, products, onClose, onDone }: Props) {
  const toast = useToast();
  const [exchangeReturns, setExchangeReturns] = useState<Record<number, number>>({});
  const [exchangeNewLines, setExchangeNewLines] = useState<CartLine[]>([]);
  const [exchangeQuery, setExchangeQuery] = useState('');
  const [exchangePayMode, setExchangePayMode] = useState<'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT'>('CASH');
  const [exchangeOffers, setExchangeOffers] = useState<PosQuote['lines']>([]);
  const [exchangePayAmount, setExchangePayAmount] = useState('');
  const [exchangeNotes, setExchangeNotes] = useState('');
  const [savingExchange, setSavingExchange] = useState(false);
  // New items cost what they would on a new bill of the same kind: MRP on a cash bill, the customer's own rate on theirs.
  // So nothing can be added before the customer is known.
  const [customer, setCustomer] = useState<PosCustomerProfile | null>(null);
  const [rates, setRates] = useState<'loading' | 'ready' | 'failed'>(bill.customerId ? 'loading' : 'ready');

  useEffect(() => {
    if (!bill.customerId) return;
    let stale = false;
    api
      .getPosCustomer(bill.customerId)
      .then((found) => {
        if (stale) return;
        setCustomer(found);
        setRates('ready');
      })
      .catch(() => {
        if (!stale) setRates('failed');
      });
    return () => {
      stale = true;
    };
  }, [bill.customerId]);

  /** Adds or takes away units of a new item; the rate is worked out again, because a bulk quantity can lower it. */
  function changeNewItem(product: Product, by: number) {
    setExchangeNewLines((prev) => {
      const qty = (prev.find((l) => l.product.id === product.id)?.qty ?? 0) + by;
      const line: CartLine = { product, qty, unitPrice: effectiveRate(product, qty, 'BASE', customer), discountAmount: 0 };
      if (qty <= 0) return prev.filter((l) => l.product.id !== product.id);
      return prev.some((l) => l.product.id === product.id)
        ? prev.map((l) => (l.product.id === product.id ? line : l))
        : [...prev, line];
    });
  }

  const exchangeReturnCredit = Math.round(
    bill.items.reduce((sum, it) => {
      const rq = exchangeReturns[it.productId] ?? 0;
      const unitRate = it.qty > 0 ? it.lineTotal / it.qty : 0;
      return sum + rq * unitRate;
    }, 0) * 100,
  ) / 100;

  useEffect(() => {
    if (exchangeNewLines.length === 0) {
      setExchangeOffers([]);
      return;
    }
    let stale = false;
    api
      .quotePosBill({
        customerId: bill.customerId ?? undefined,
        items: exchangeNewLines.map((l) => ({ productId: l.product.id, qty: l.qty, unitPrice: l.unitPrice })),
      })
      .then((quote) => {
        if (!stale) setExchangeOffers(quote.lines);
      })
      .catch(() => {
        if (!stale) setExchangeOffers([]);
      });
    return () => {
      stale = true;
    };
  }, [bill, exchangeNewLines]);

  const exchangeNewTotal = billTotals(exchangeNewLines, exchangeOffers, 0, customer).total;

  const exchangeNetDiff = Math.round((exchangeNewTotal - exchangeReturnCredit) * 100) / 100;

  async function handleConfirmExchange(e: React.FormEvent) {
    e.preventDefault();
    const returnItems = Object.entries(exchangeReturns)
      .filter(([, q]) => q > 0)
      .map(([pid, qty]) => ({ productId: Number(pid), qty }));
    if (returnItems.length === 0) {
      toast.error('Select at least one item to return/exchange');
      return;
    }

    const extraDue = Math.max(0, exchangeNetDiff);
    const payAmt = exchangePayAmount.trim() !== '' ? Number(exchangePayAmount) : extraDue;
    if (extraDue > 0.01 && exchangePayMode !== 'KHATA_CREDIT' && payAmt + 0.01 < extraDue && !bill.customerId) {
      toast.error(`Collect at least ${formatINR(extraDue)} extra for this exchange`);
      return;
    }

    setSavingExchange(true);
    try {
      const res = await api.exchangePosBill(bill.id, {
        returnItems,
        newItems: exchangeNewLines.map((l) => ({
          productId: l.product.id,
          qty: l.qty,
          unitPrice: l.unitPrice,
        })),
        payments:
          extraDue > 0.01 && payAmt > 0
            ? [{ method: exchangePayMode, amount: payAmt, referenceNo: 'Exchange' }]
            : undefined,
        refundMethod: exchangeNetDiff < 0 ? exchangePayMode : undefined,
        notes: exchangeNotes.trim() || undefined,
      });
      toast.success(
        res.netDifference > 0.01
          ? `Exchange completed · Extra collected ${formatINR(res.netDifference)}${res.change > 0 ? ` · Change ${formatINR(res.change)}` : ''}`
          : res.netDifference < -0.01
            ? `Exchange completed · Give back ${formatINR(Math.abs(res.netDifference))}`
            : 'Even exchange completed!',
      );
      onDone(res.bill);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingExchange(false);
    }
  }

  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true">
      <form className="modal" onSubmit={handleConfirmExchange} style={{ maxWidth: 680 }}>
        <div className="card-head">
          <h2>Exchange Items — {bill.billNumber}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>
        <div className="card-body stack" style={{ gap: 14 }}>
          <div>
            <div className="strong" style={{ marginBottom: 6 }}>1. Select Returned Items from Original Bill</div>
            <div className="stack" style={{ gap: 6 }}>
              {bill.items.map((it) => {
                const rq = exchangeReturns[it.productId] ?? 0;
                const unitRate = it.qty > 0 ? Math.round((it.lineTotal / it.qty) * 100) / 100 : 0;
                return (
                  <div key={it.productId} className="spread" style={{ padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                    <div>
                      <div className="strong">{it.productName}</div>
                      <div className="subtle">Billed: {it.qty} × {formatINR(unitRate)}</div>
                    </div>
                    <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                      <span className="subtle">Return Qty:</span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          setExchangeReturns((prev) => ({ ...prev, [it.productId]: Math.max(0, rq - 1) }))
                        }
                      >
                        -
                      </button>
                      <strong style={{ minWidth: 20, textAlign: 'center' }}>{rq}</strong>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          setExchangeReturns((prev) => ({ ...prev, [it.productId]: Math.min(it.qty, rq + 1) }))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <div className="strong" style={{ marginBottom: 6 }}>2. Add Replacement / Extra Items Taken</div>
            <input
              className="input"
              placeholder={rates === 'loading' ? "Loading the customer's rates..." : 'Search product to add for exchange...'}
              disabled={rates !== 'ready'}
              value={exchangeQuery}
              onChange={(e) => setExchangeQuery(e.target.value)}
            />
            {rates === 'failed' && (
              <p style={{ margin: '6px 0 0', color: 'var(--danger)', fontSize: '0.85rem' }}>
                The customer could not be loaded, so new items cannot be priced. Close this window and open it again.
              </p>
            )}
            {exchangeQuery.trim() && (
              <div style={{ maxHeight: 130, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)', marginTop: 4 }}>
                {products
                  .filter(
                    (p) =>
                      (p.availableStock ?? 0) > 0 &&
                      (p.name.toLowerCase().includes(exchangeQuery.toLowerCase()) ||
                        (p.sku || '').toLowerCase().includes(exchangeQuery.toLowerCase())),
                  )
                  .slice(0, 6)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="spread"
                      style={{ width: '100%', padding: '7px 10px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
                      onClick={() => {
                        changeNewItem(p, 1);
                        setExchangeQuery('');
                      }}
                    >
                      <span className="row" style={{ gap: 8 }}><strong>{p.name}</strong> <StockBadge product={p} /></span>
                      <span>{formatINR(effectiveRate(p, 1, 'BASE', customer))}</span>
                    </button>
                  ))}
              </div>
            )}
            {exchangeNewLines.length > 0 && (
              <div className="stack" style={{ gap: 6, marginTop: 8 }}>
                {exchangeNewLines.map((nl) => (
                  <div key={nl.product.id} className="spread" style={{ padding: '6px 10px', background: '#f8fafc', borderRadius: 'var(--radius)' }}>
                    <span><strong>{nl.product.name}</strong> ({formatINR(nl.unitPrice)})</span>
                    <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => changeNewItem(nl.product, -1)}
                      >
                        -
                      </button>
                      <strong>{nl.qty}</strong>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => changeNewItem(nl.product, 1)}
                      >
                        +
                      </button>
                      <strong style={{ minWidth: 70, textAlign: 'right' }}>{formatINR(nl.unitPrice * nl.qty)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="stack" style={{ gap: 8, padding: 10, background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
            <div className="spread subtle"><span>Return Credit:</span><strong>{formatINR(exchangeReturnCredit)}</strong></div>
            <div className="spread subtle"><span>New Items Total:</span><strong>{formatINR(exchangeNewTotal)}</strong></div>
            <div className="spread">
              <strong>
                {exchangeNetDiff > 0.01
                  ? 'Extra Money to Collect'
                  : exchangeNetDiff < -0.01
                    ? 'Refund / Credit Due to Customer'
                    : 'Net Difference (Even Exchange)'}
              </strong>
              <strong style={{ color: exchangeNetDiff > 0.01 ? 'var(--danger)' : 'var(--success)' }}>
                {formatINR(Math.abs(exchangeNetDiff))}
              </strong>
            </div>
            {exchangeNetDiff > 0.01 && (
              <div className="form-grid" style={{ marginTop: 6 }}>
                <div className="field">
                  <label>Extra Payment Mode</label>
                  <select
                    className="input"
                    value={exchangePayMode}
                    onChange={(e) => setExchangePayMode(e.target.value as 'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT')}
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">CARD</option>
                    {bill.customerId && <option value="KHATA_CREDIT">KHATA (Baaki)</option>}
                  </select>
                </div>
                <div className="field">
                  <label>Amount Collected (INR)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={String(exchangeNetDiff)}
                    value={exchangePayAmount}
                    onChange={(e) => setExchangePayAmount(e.target.value)}
                  />
                </div>
              </div>
            )}
            {exchangeNetDiff < -0.01 && (
              <div className="field" style={{ marginTop: 6 }}>
                <label>Give the money back by</label>
                <select
                  className="input"
                  value={exchangePayMode}
                  onChange={(e) => setExchangePayMode(e.target.value as 'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT')}
                >
                  <option value="CASH">Cash from the drawer</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  {bill.customerId && <option value="KHATA_CREDIT">Khata</option>}
                </select>
                <span className="subtle">Anything this bill still has on khata is reduced first.</span>
              </div>
            )}
            <div className="field">
              <label>Exchange Notes (optional)</label>
              <input className="input" placeholder="e.g. Exchanged size/brand" value={exchangeNotes} onChange={(e) => setExchangeNotes(e.target.value)} />
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-accent" disabled={savingExchange}>
              {savingExchange && <span className="spinner" />} Complete Exchange &amp; Print
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, statusTone, type ReturnCondition, type ReturnRequest } from '../core/models';

export function AdminReturnsPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const [reviewing, setReviewing] = useState<ReturnRequest | null>(null);
  const [resolution, setResolution] = useState('REFUND_ORIGINAL');
  const [itemConditions, setItemConditions] = useState<Record<number, ReturnCondition>>({});
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await api.getAllReturns(statusFilter || undefined);
      setReturnsList(data);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load returns'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [statusFilter]);

  function openReview(r: ReturnRequest) {
    setReviewing(r);
    setResolution(r.resolution || 'REFUND_ORIGINAL');
    const conds: Record<number, ReturnCondition> = {};
    for (const item of r.items) {
      conds[item.id] = (item.condition as ReturnCondition) || 'SEALED_RESELLABLE';
    }
    setItemConditions(conds);
    setNotes('');
  }

  async function submitReview(status: 'APPROVED' | 'COMPLETED' | 'REJECTED') {
    if (!reviewing) return;
    setSubmitting(true);
    try {
      await api.reviewReturn(reviewing.id, {
        status,
        resolution,
        notes: notes.trim() || undefined,
        items: reviewing.items.map((item) => ({
          id: item.id,
          condition: itemConditions[item.id] || 'SEALED_RESELLABLE',
        })),
      });
      toast.success(`Return ${reviewing.returnNumber} marked ${status}`);
      setReviewing(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to review return'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Returns (RMA) &amp; Credit Notes</h1>
          <p>Inspect returned items, restore sealed stock or write off damaged/expired stock, and issue Khata credit notes.</p>
        </div>
        <div className="row">
          <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="REQUESTED">Requested</option>
            <option value="APPROVED">Approved</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
      </div>

      <section className="card">
        <div className="card-body">
          {loading ? (
            <div className="skeleton" style={{ height: 180 }} />
          ) : returnsList.length === 0 ? (
            <p className="muted">No return requests found.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>RMA #</th>
                    <th>Customer</th>
                    <th>Order / Bill</th>
                    <th>Items</th>
                    <th>Resolution</th>
                    <th>Status</th>
                    <th>Credit Note</th>
                    <th style={{ textAlign: 'right' }}>Refund</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {returnsList.map((r) => (
                    <tr key={r.id}>
                      <td className="strong">{r.returnNumber}</td>
                      <td>
                        <div>{r.user?.name || `User #${r.userId}`}</div>
                        <div className="subtle">{r.user?.email}</div>
                      </td>
                      <td>{r.order?.orderNumber || (r.orderId ? `Order #${r.orderId}` : r.posBill?.billNumber || 'POS')}</td>
                      <td>
                        {r.items.map((i) => (
                          <div key={i.id} className="subtle">
                            {i.product?.name || `#${i.productId}`} ×{i.qty} ({i.condition})
                          </div>
                        ))}
                      </td>
                      <td>{r.resolution}</td>
                      <td>
                        <span className={`badge ${statusTone(r.status)}`}>{r.status}</span>
                      </td>
                      <td>{r.creditNoteNo || '—'}</td>
                      <td style={{ textAlign: 'right' }}>{formatINR(r.refundAmount)}</td>
                      <td>
                        {!can('returnRequest.authorize') ? (
                          <span className="subtle">—</span>
                        ) : r.status === 'REQUESTED' ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openReview(r)}>
                            Review
                          </button>
                        ) : (
                          r.status === 'APPROVED' ? (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() =>
                                void api
                                  .reviewReturn(r.id, { status: 'COMPLETED' })
                                  .then(load)
                                  .catch((err) => toast.error(errorMessage(err)))
                              }
                            >
                              Mark refund paid / done
                            </button>
                          ) : (
                            <span className="subtle">Resolved</span>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {reviewing && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 620 }}>
            <div className="card-head">
              <h2>Review {reviewing.returnNumber}</h2>
              <button type="button" className="icon-btn" onClick={() => setReviewing(null)} disabled={submitting}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack" style={{ gap: 14 }}>
              <div>
                <div className="subtle">Customer Reason</div>
                <div className="strong">{reviewing.reason}</div>
              </div>

              <div className="stack" style={{ gap: 8 }}>
                <span className="strong">Inspect Item Conditions</span>
                {reviewing.items.map((item) => (
                  <div key={item.id} className="spread" style={{ gap: 12, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <div>
                      <div className="strong">{item.product?.name || `Product #${item.productId}`}</div>
                      <div className="subtle">
                        Qty: {item.qty} · Refund: {formatINR(item.refundLineAmount)}
                        {item.batch?.batchNumber ? ` · Batch ${item.batch.batchNumber}` : ''}
                      </div>
                    </div>
                    <select
                      className="input"
                      style={{ width: 200 }}
                      value={itemConditions[item.id] || 'SEALED_RESELLABLE'}
                      onChange={(e) =>
                        setItemConditions((prev) => ({
                          ...prev,
                          [item.id]: e.target.value as ReturnCondition,
                        }))
                      }
                    >
                      <option value="SEALED_RESELLABLE">SEALED_RESELLABLE (Restore Stock)</option>
                      <option value="DAMAGED">DAMAGED (Write-off)</option>
                      <option value="EXPIRED">EXPIRED (Write-off)</option>
                    </select>
                  </div>
                ))}
              </div>

              <div className="field">
                <label>Resolution</label>
                <select className="input" value={resolution} onChange={(e) => setResolution(e.target.value)}>
                  {reviewing.resolution === 'REFUND_KHATA' && <option value="REFUND_KHATA">Khata credit (old khata order)</option>}
                  <option value="REFUND_ORIGINAL">Refund to original payment</option>
                  <option value="REPLACEMENT">REPLACEMENT</option>
                </select>
              </div>

              <div className="field">
                <label>Inspection Notes (optional)</label>
                <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-danger" onClick={() => submitReview('REJECTED')} disabled={submitting}>
                  Reject
                </button>
                <button type="button" className="btn btn-outline" onClick={() => submitReview('APPROVED')} disabled={submitting}>
                  Approve
                </button>
                <button type="button" className="btn btn-primary" onClick={() => submitReview('COMPLETED')} disabled={submitting}>
                  {submitting && <span className="spinner" />} Approve &amp; Complete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

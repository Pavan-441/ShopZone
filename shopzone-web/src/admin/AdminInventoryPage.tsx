import { useEffect, useState } from 'react';
import { StockBadge } from '../components/StockBadge';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type InventoryAlerts, type Product, type ProductBatch, type StockMovement } from '../core/models';

export function AdminInventoryPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [tab, setTab] = useState<'batches' | 'movements' | 'alerts'>('batches');
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [alerts, setAlerts] = useState<InventoryAlerts>({ lowStock: [], expiringSoon: [] });
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [addingOpen, setAddingOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<ProductBatch | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjNotes, setAdjNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [newBatch, setNewBatch] = useState({
    productId: '',
    batchNumber: '',
    expiryDate: '',
    rackLocation: '',
    purchaseRate: '',
    mrp: '',
    sellingPrice: '',
    quantity: '',
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [b, m, a, p] = await Promise.all([
        api.getInventoryBatches(),
        can('stockMovement.view') ? api.getInventoryMovements() : [],
        api.getInventoryAlerts(),
        api.getAllProducts(),
      ]);
      setBatches(b);
      setMovements(m);
      setAlerts(a);
      setProducts(p);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function submitNewBatch(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.addInventoryBatch({
        productId: Number(newBatch.productId),
        batchNumber: newBatch.batchNumber,
        expiryDate: newBatch.expiryDate || undefined,
        rackLocation: newBatch.rackLocation || undefined,
        purchaseRate: Number(newBatch.purchaseRate),
        mrp: Number(newBatch.mrp),
        sellingPrice: Number(newBatch.sellingPrice),
        quantity: Number(newBatch.quantity),
      });
      toast.success('Batch added to inventory');
      setAddingOpen(false);
      setNewBatch({ productId: '', batchNumber: '', expiryDate: '', rackLocation: '', purchaseRate: '', mrp: '', sellingPrice: '', quantity: '' });
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    setSaving(true);
    try {
      await api.adjustInventoryStock({
        batchId: adjusting.id,
        qtyDelta: Number(adjDelta),
        notes: adjNotes,
      });
      toast.success('Stock adjusted');
      setAdjusting(null);
      setAdjDelta('');
      setAdjNotes('');
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const productById = new Map(products.map((p) => [p.id, p]));
  const outOfStock = alerts.lowStock.filter((p) => p.availableStock <= 0);
  const runningLow = alerts.lowStock.filter((p) => p.availableStock > 0);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Batch Inventory &amp; FEFO Stock</h1>
          <p>
            {outOfStock.length} out of stock, {runningLow.length} low on stock, {alerts.expiringSoon.length} batch(es) expiring within 30 days
          </p>
        </div>
        {can('stockBatch.create') && (
          <button type="button" className="btn btn-accent" onClick={() => setAddingOpen(true)}>
            <i className="fas fa-plus" /> Add Batch
          </button>
        )}
      </div>

      <section className="card">
        <div className="tabs" style={{ padding: '0 14px' }}>
          <button type="button" className={`tab ${tab === 'batches' ? 'active' : ''}`} onClick={() => setTab('batches')}>
            Batches ({batches.length})
          </button>
          {can('stockMovement.view') && (
            <button type="button" className={`tab ${tab === 'movements' ? 'active' : ''}`} onClick={() => setTab('movements')}>
              Stock Movements ({movements.length})
            </button>
          )}
          <button type="button" className={`tab ${tab === 'alerts' ? 'active' : ''}`} onClick={() => setTab('alerts')}>
            Alerts ({alerts.lowStock.length + alerts.expiringSoon.length})
          </button>
        </div>

        {loading ? (
          <div className="card-body"><div className="skeleton" style={{ height: 180 }} /></div>
        ) : tab === 'batches' ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Product</th><th>Total stock</th><th>Batch</th><th>Expiry</th><th>Cost</th><th>Selling</th><th>In this batch</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {batches.map((b) => {
                  // Not among the products any more: it was deleted, but its batches stay on record.
                  const product = productById.get(b.productId);
                  return (
                    <tr key={b.id}>
                      <td>
                        <div className="strong">{b.product?.name || `#${b.productId}`}</div>
                        <div className="subtle">{b.product?.sku}{product?.enabled === false && ' (switched off)'}</div>
                      </td>
                      <td>{product ? <StockBadge product={product} /> : <span className="subtle">Deleted</span>}</td>
                      <td><code>{b.batchNumber}</code>{b.rackLocation ? <div className="subtle">Rack: {b.rackLocation}</div> : null}</td>
                      <td>{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : 'No expiry'}</td>
                      <td>{formatINR(b.purchaseRate)}</td>
                      <td>{formatINR(b.sellingPrice)}</td>
                      <td><strong>{b.availableQty}</strong> / {b.initialQty}</td>
                      <td>
                        {/* A used-up batch is history, not a warning: the product may have plenty in other batches. */}
                        <span className={`badge ${b.status === 'ACTIVE' ? 'success' : b.status === 'DEPLETED' ? '' : 'danger'}`}>
                          {b.status}
                        </span>
                      </td>
                      <td>
                        {can('stockAdjustment.create') && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdjusting(b); setAdjDelta(''); setAdjNotes(''); }}>
                            Adjust
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : tab === 'movements' ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Time</th><th>Product</th><th>Batch</th><th>Type</th><th>Delta</th><th>Balance</th><th>Notes</th></tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.createdAt).toLocaleString()}</td>
                    <td>{m.product?.name || `#${m.productId}`}</td>
                    <td><code>{m.batch?.batchNumber || '—'}</code></td>
                    <td><span className="badge info">{m.movementType}</span></td>
                    <td style={{ color: m.qtyDelta >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </td>
                    <td>{m.balanceAfter}</td>
                    <td className="subtle">{m.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card-body stack">
            <h3>Out of Stock and Low Stock Products</h3>
            {alerts.lowStock.length === 0 ? (
              <p className="muted">All products are above reorder levels.</p>
            ) : (
              [...outOfStock, ...runningLow].map((p) => (
                <div key={p.id} className="row" style={{ gap: 10 }}>
                  <StockBadge product={p} />
                  <span><strong>{p.name}</strong> ({p.sku}), reorder at {p.reorderLevel}</span>
                </div>
              ))
            )}
            <h3 style={{ marginTop: 8 }}>Expiring Within 30 Days</h3>
            {alerts.expiringSoon.length === 0 ? (
              <p className="muted">No batches expiring within 30 days.</p>
            ) : (
              alerts.expiringSoon.map((b) => (
                <div key={b.id} className="alert error">
                  <i className="fas fa-clock" />
                  <span><strong>{b.product?.name}</strong> (Batch <code>{b.batchNumber}</code>) — {b.availableQty} units expire on {new Date(b.expiryDate!).toLocaleDateString()}</span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {addingOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={submitNewBatch}>
            <div className="card-head">
              <h2>Add Stock Batch</h2>
              <button type="button" className="icon-btn" onClick={() => setAddingOpen(false)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field span-2">
                <label>Product</label>
                <select
                  className="select"
                  required
                  value={newBatch.productId}
                  onChange={(e) => {
                    const p = products.find((x) => String(x.id) === e.target.value);
                    setNewBatch({
                      ...newBatch,
                      productId: e.target.value,
                      mrp: p ? String(p.mrp ?? p.price) : newBatch.mrp,
                      sellingPrice: p ? String(p.price) : newBatch.sellingPrice,
                      purchaseRate: p ? String(Math.round(p.price * 0.75 * 100) / 100) : newBatch.purchaseRate,
                    });
                  }}
                >
                  <option value="">Select a product...</option>
                  {products.filter((p) => p.enabled !== false).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.sku || `#${p.id}`})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Batch number</label>
                <input className="input" required placeholder="e.g. B2026-01" value={newBatch.batchNumber} onChange={(e) => setNewBatch({ ...newBatch, batchNumber: e.target.value })} />
              </div>
              <div className="field">
                <label>Quantity</label>
                <input className="input" type="number" min="1" required value={newBatch.quantity} onChange={(e) => setNewBatch({ ...newBatch, quantity: e.target.value })} />
              </div>
              <div className="field">
                <label>Expiry date (optional)</label>
                <input className="input" type="date" value={newBatch.expiryDate} onChange={(e) => setNewBatch({ ...newBatch, expiryDate: e.target.value })} />
              </div>
              <div className="field">
                <label>Rack location (optional)</label>
                <input className="input" value={newBatch.rackLocation} onChange={(e) => setNewBatch({ ...newBatch, rackLocation: e.target.value })} />
              </div>
              <div className="field">
                <label>Purchase rate (INR)</label>
                <input className="input" type="number" step="0.01" min="0" required value={newBatch.purchaseRate} onChange={(e) => setNewBatch({ ...newBatch, purchaseRate: e.target.value })} />
              </div>
              <div className="field">
                <label>Selling price (INR)</label>
                <input className="input" type="number" step="0.01" min="0" required value={newBatch.sellingPrice} onChange={(e) => setNewBatch({ ...newBatch, sellingPrice: e.target.value })} />
              </div>
              <div className="field span-2">
                <label>MRP (INR)</label>
                <input className="input" type="number" step="0.01" min="0" required value={newBatch.mrp} onChange={(e) => setNewBatch({ ...newBatch, mrp: e.target.value })} />
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAddingOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Save batch
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {adjusting && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={submitAdjustment}>
            <div className="card-head">
              <h2>Adjust Batch {adjusting.batchNumber}</h2>
              <button type="button" className="icon-btn" onClick={() => setAdjusting(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              <p className="muted">Current available quantity: <strong>{adjusting.availableQty}</strong></p>
              <div className="field">
                <label>Quantity change (+ to add, - to deduct)</label>
                <input className="input" type="number" required placeholder="e.g. 10 or -2" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} />
              </div>
              <div className="field">
                <label>Reason / notes</label>
                <input className="input" required placeholder="e.g. Physical stock count or damaged unit" value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} />
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAdjusting(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving && <span className="spinner" />} Apply adjustment
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

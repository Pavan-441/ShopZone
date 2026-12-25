import { useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  type PartyLedgerEntry,
  type Product,
  type PurchaseBill,
  type PurchaseOrder,
  type Supplier,
} from '../core/models';

export function AdminPurchasesPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [tab, setTab] = useState<'suppliers' | 'orders' | 'bills'>('suppliers');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [bills, setBills] = useState<PurchaseBill[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Supplier Modal
  const [supModal, setSupModal] = useState<Supplier | 'new' | null>(null);
  const [supForm, setSupForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    gstin: '',
    stateCode: '36',
    address: '',
    paymentTermsDays: '30',
  });

  // Ledger / Payment Modal
  const [ledgerData, setLedgerData] = useState<{ supplier: Supplier; entries: PartyLedgerEntry[] } | null>(null);
  const [payModal, setPayModal] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('UPI');
  const [payNotes, setPayNotes] = useState('');

  // PO Modal
  const [poOpen, setPoOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<Array<{ productId: string; orderedQty: string; expectedRate: string }>>([
    { productId: '', orderedQty: '10', expectedRate: '0' },
  ]);

  // Purchase Bill (GRN) Modal
  const [billOpen, setBillOpen] = useState(false);
  const [billSupplierId, setBillSupplierId] = useState('');
  const [billPoId, setBillPoId] = useState<number | undefined>(undefined);
  const [supplierBillNo, setSupplierBillNo] = useState('');
  const [billPaid, setBillPaid] = useState('0');
  const [billLines, setBillLines] = useState<
    Array<{
      productId: string;
      batchNumber: string;
      expiryDate: string;
      qty: string;
      freeQty: string;
      unitMode: 'BASE' | 'SECONDARY';
      purchaseRate: string;
      mrp: string;
      sellingPrice: string;
      gstRate: string;
    }>
  >([]);

  async function loadAll() {
    setLoading(true);
    try {
      const [s, o, b, p] = await Promise.all([
        api.getSuppliers(),
        can('purchaseOrder.view') ? api.getPurchaseOrders() : [],
        can('purchaseBill.view') ? api.getPurchaseBills() : [],
        api.getAllProducts(),
      ]);
      setSuppliers(s);
      setPos(o);
      setBills(b);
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

  function openSupplierModal(s: Supplier | 'new') {
    setSupModal(s);
    if (s === 'new') {
      setSupForm({ name: '', contactPerson: '', phone: '', email: '', gstin: '', stateCode: '36', address: '', paymentTermsDays: '30' });
    } else {
      setSupForm({
        name: s.name,
        contactPerson: s.contactPerson ?? '',
        phone: s.phone,
        email: s.email ?? '',
        gstin: s.gstin ?? '',
        stateCode: s.stateCode,
        address: s.address ?? '',
        paymentTermsDays: String(s.paymentTermsDays),
      });
    }
  }

  async function saveSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...supForm,
        paymentTermsDays: Number(supForm.paymentTermsDays) || 30,
      };
      if (supModal === 'new') {
        await api.createSupplier(payload);
        toast.success('Supplier added');
      } else if (supModal) {
        await api.updateSupplier(supModal.id, payload);
        toast.success('Supplier updated');
      }
      setSupModal(null);
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payModal) return;
    setSaving(true);
    try {
      await api.recordSupplierPayment(payModal.id, {
        amount: Number(payAmount),
        paymentMode: payMode,
        notes: payNotes || undefined,
      });
      toast.success('Supplier payment recorded');
      setPayModal(null);
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function submitPo(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createPurchaseOrder({
        supplierId: Number(poSupplierId),
        notes: poNotes || undefined,
        items: poLines.map((l) => ({
          productId: Number(l.productId),
          orderedQty: Number(l.orderedQty),
          expectedRate: Number(l.expectedRate),
        })),
      });
      toast.success('Purchase Order created');
      setPoOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  /** The products to choose from on a line: those in use, and the one already on it, which may have been switched off since. */
  const choices = (chosenId: string) => products.filter((p) => p.enabled !== false || String(p.id) === chosenId);

  function openBillModal(po?: PurchaseOrder) {
    if (po) {
      setBillSupplierId(String(po.supplierId));
      setBillPoId(po.id);
      setSupplierBillNo('');
      setBillPaid('0');
      setBillLines(
        po.items.map((i) => {
          const p = products.find((x) => x.id === i.productId);
          return {
            productId: String(i.productId),
            batchNumber: `B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`,
            expiryDate: '',
            qty: String(Math.max(1, i.orderedQty - i.receivedQty)),
            freeQty: '0',
            unitMode: 'BASE',
            purchaseRate: String(i.expectedRate),
            mrp: String(p?.mrp ?? p?.price ?? i.expectedRate),
            sellingPrice: String(p?.price ?? i.expectedRate),
            gstRate: '0',
          };
        }),
      );
    } else {
      setBillSupplierId(suppliers[0] ? String(suppliers[0].id) : '');
      setBillPoId(undefined);
      setSupplierBillNo('');
      setBillPaid('0');
      setBillLines([
        {
          productId: '',
          batchNumber: `B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`,
          expiryDate: '',
          qty: '10',
          freeQty: '0',
          unitMode: 'BASE',
          purchaseRate: '0',
          mrp: '0',
          sellingPrice: '0',
          gstRate: '0',
        },
      ]);
    }
    setBillOpen(true);
  }

  async function submitBill(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createPurchaseBill({
        supplierId: Number(billSupplierId),
        supplierBillNo,
        purchaseOrderId: billPoId,
        paidAmount: Number(billPaid) || 0,
        items: billLines.map((l) => ({
          productId: Number(l.productId),
          batchNumber: l.batchNumber,
          expiryDate: l.expiryDate || undefined,
          qty: Number(l.qty),
          freeQty: Number(l.freeQty) || 0,
          unitMode: l.unitMode,
          purchaseRate: Number(l.purchaseRate),
          mrp: Number(l.mrp),
          sellingPrice: Number(l.sellingPrice),
          gstRate: Number(l.gstRate) || 0,
        })),
      });
      toast.success('Purchase Bill posted & inventory batches updated!');
      setBillOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Suppliers &amp; Purchases (GRN)</h1>
          <p>
            {suppliers.length} suppliers
            {can('purchaseOrder.view') && ` · ${pos.length} POs`}
            {can('purchaseBill.view') && ` · ${bills.length} purchase bills`}
          </p>
        </div>
        <div className="row wrap">
          {can('supplier.create') && (
            <button type="button" className="btn btn-outline" onClick={() => openSupplierModal('new')}>
              <i className="fas fa-plus" /> Add Supplier
            </button>
          )}
          {can('purchaseOrder.create') && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={suppliers.length === 0}
              onClick={() => {
                setPoSupplierId(suppliers[0] ? String(suppliers[0].id) : '');
                setPoNotes('');
                setPoLines([{ productId: '', orderedQty: '10', expectedRate: '0' }]);
                setPoOpen(true);
              }}
            >
              <i className="fas fa-file-invoice" /> New PO
            </button>
          )}
          {can('purchaseBill.create') && (
            <button type="button" className="btn btn-accent" disabled={suppliers.length === 0} onClick={() => openBillModal()}>
              <i className="fas fa-truck-ramp-box" /> Post Purchase Bill (GRN)
            </button>
          )}
        </div>
      </div>

      <section className="card">
        <div className="tabs" style={{ padding: '0 14px' }}>
          <button type="button" className={`tab ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
            Suppliers ({suppliers.length})
          </button>
          {can('purchaseOrder.view') && (
            <button type="button" className={`tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
              Purchase Orders ({pos.length})
            </button>
          )}
          {can('purchaseBill.view') && (
            <button type="button" className={`tab ${tab === 'bills' ? 'active' : ''}`} onClick={() => setTab('bills')}>
              Purchase Bills / GRN ({bills.length})
            </button>
          )}
        </div>

        {loading ? (
          <div className="card-body"><div className="skeleton" style={{ height: 180 }} /></div>
        ) : tab === 'suppliers' ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Supplier</th><th>Phone</th><th>GSTIN</th><th>Payable</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="strong">{s.name}</div>
                      <div className="subtle">{s.contactPerson || '—'}</div>
                    </td>
                    <td>{s.phone}</td>
                    <td><code>{s.gstin || 'Unregistered'}</code></td>
                    <td>
                      <strong style={{ color: s.currentPayable > 0 ? 'var(--danger)' : 'var(--success)' }}>
                        {formatINR(s.currentPayable)}
                      </strong>
                    </td>
                    <td>
                      <div className="row">
                        {can('supplier.update') && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openSupplierModal(s)}>Edit</button>
                        )}
                        {can('supplierLedger.view') && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => api.getSupplierLedger(s.id).then(setLedgerData).catch((e) => toast.error(errorMessage(e)))}
                          >
                            Ledger
                          </button>
                        )}
                        {can('supplierPayment.create') && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setPayModal(s);
                              setPayAmount(s.currentPayable > 0 ? String(s.currentPayable) : '');
                              setPayNotes('');
                            }}
                          >
                            Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {suppliers.length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 28 }}>No suppliers yet. Add your first vendor to create POs &amp; GRNs.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === 'orders' ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>PO #</th><th>Supplier</th><th>Items</th><th>Estimated</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {pos.map((po) => (
                  <tr key={po.id}>
                    <td><strong>{po.poNumber}</strong></td>
                    <td>{po.supplier?.name}</td>
                    <td>{po.items.map((i) => `${i.product?.name} (${i.receivedQty}/${i.orderedQty})`).join(', ')}</td>
                    <td>{formatINR(po.totalEstimated)}</td>
                    <td><span className={`badge ${po.status === 'RECEIVED' ? 'success' : po.status === 'CANCELLED' ? 'danger' : 'info'}`}>{po.status}</span></td>
                    <td>
                      <div className="row">
                        {can('purchaseOrder.update') && po.status === 'DRAFT' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => api.updatePurchaseOrderStatus(po.id, 'SENT').then(loadAll)}
                          >
                            Mark Sent
                          </button>
                        )}
                        {can('purchaseBill.create') && po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                          <button type="button" className="btn btn-accent btn-sm" onClick={() => openBillModal(po)}>
                            Receive GRN
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {pos.length === 0 && (
                  <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 28 }}>No purchase orders yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Bill #</th><th>Supplier Inv</th><th>Supplier</th><th>Items</th><th>Total</th><th>Paid</th><th>Status</th></tr>
              </thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.billNumber}</strong>{b.purchaseOrder ? <div className="subtle">{b.purchaseOrder.poNumber}</div> : null}</td>
                    <td><code>{b.supplierBillNo}</code></td>
                    <td>{b.supplier?.name}</td>
                    <td>{b.items.map((i) => `${i.product?.name} (${i.qty}${i.freeQty > 0 ? `+${i.freeQty}` : ''})`).join(', ')}</td>
                    <td><strong>{formatINR(b.totalAmount)}</strong></td>
                    <td>{formatINR(b.paidAmount)}</td>
                    <td><span className={`badge ${b.paymentStatus === 'PAID' ? 'success' : b.paymentStatus === 'PARTIAL' ? 'warning' : 'danger'}`}>{b.paymentStatus}</span></td>
                  </tr>
                ))}
                {bills.length === 0 && (
                  <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 28 }}>No purchase bills posted yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {supModal && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={saveSupplier}>
            <div className="card-head">
              <h2>{supModal === 'new' ? 'Add Supplier' : 'Edit Supplier'}</h2>
              <button type="button" className="icon-btn" onClick={() => setSupModal(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field span-2"><label>Company / Supplier Name</label><input className="input" required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></div>
              <div className="field"><label>Contact Person</label><input className="input" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} /></div>
              <div className="field"><label>Phone</label><input className="input" required value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></div>
              <div className="field"><label>Email</label><input className="input" type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} /></div>
              <div className="field"><label>GSTIN (optional)</label><input className="input" maxLength={15} value={supForm.gstin} onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })} /></div>
              <div className="field span-2"><label>Address</label><input className="input" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setSupModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>{saving && <span className="spinner" />} Save</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {payModal && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={submitPayment}>
            <div className="card-head">
              <h2>Pay {payModal.name}</h2>
              <button type="button" className="icon-btn" onClick={() => setPayModal(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              <p className="muted">Current Payable: <strong>{formatINR(payModal.currentPayable)}</strong></p>
              <div className="field"><label>Amount (INR)</label><input className="input" type="number" step="0.01" min="0.01" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
              <div className="field">
                <label>Payment Mode</label>
                <select className="select" value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                  <option value="UPI">UPI</option>
                  <option value="BANK">Bank Transfer / NEFT</option>
                  <option value="CASH">Cash</option>
                </select>
              </div>
              <div className="field"><label>Notes / Reference</label><input className="input" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} /></div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setPayModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <span className="spinner" />} Record Payment</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {ledgerData && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 680 }}>
            <div className="card-head">
              <h2>Ledger: {ledgerData.supplier.name}</h2>
              <button type="button" className="icon-btn" onClick={() => setLedgerData(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              <div>Current Payable: <strong>{formatINR(ledgerData.supplier.currentPayable)}</strong></div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Type</th><th>Mode</th><th>Amount</th><th>Balance</th><th>Notes</th></tr></thead>
                  <tbody>
                    {ledgerData.entries.map((e) => (
                      <tr key={e.id}>
                        <td>{new Date(e.createdAt).toLocaleDateString()}</td>
                        <td><span className={`badge ${e.entryType === 'CREDIT' ? 'danger' : 'success'}`}>{e.entryType}</span></td>
                        <td>{e.paymentMode || '—'}</td>
                        <td>{formatINR(e.amount)}</td>
                        <td><strong>{formatINR(e.balanceAfter)}</strong></td>
                        <td className="subtle">{e.notes || '—'}</td>
                      </tr>
                    ))}
                    {ledgerData.entries.length === 0 && <tr><td colSpan={6} className="muted">No ledger entries yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {poOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" style={{ maxWidth: 640 }} onSubmit={submitPo}>
            <div className="card-head">
              <h2>New Purchase Order</h2>
              <button type="button" className="icon-btn" onClick={() => setPoOpen(false)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              <div className="field">
                <label>Supplier</label>
                <select className="select" required value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)}>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {poLines.map((line, idx) => (
                <div key={idx} className="row wrap">
                  <select
                    className="select"
                    style={{ flex: 2 }}
                    required
                    value={line.productId}
                    onChange={(e) => {
                      const p = products.find((x) => String(x.id) === e.target.value);
                      const next = [...poLines];
                      next[idx] = { ...line, productId: e.target.value, expectedRate: p ? String(Math.round(p.price * 0.75 * 100) / 100) : line.expectedRate };
                      setPoLines(next);
                    }}
                  >
                    <option value="">Select product...</option>
                    {choices(line.productId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <input className="input" type="number" min="1" placeholder="Qty" style={{ width: 90 }} value={line.orderedQty} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, orderedQty: e.target.value }; setPoLines(next); }} />
                  <input className="input" type="number" step="0.01" min="0" placeholder="Rate" style={{ width: 110 }} value={line.expectedRate} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, expectedRate: e.target.value }; setPoLines(next); }} />
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPoLines([...poLines, { productId: '', orderedQty: '10', expectedRate: '0' }])}>
                + Add line
              </button>
              <div className="field"><label>Notes</label><input className="input" value={poNotes} onChange={(e) => setPoNotes(e.target.value)} /></div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setPoOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <span className="spinner" />} Create PO</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {billOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" style={{ maxWidth: 760 }} onSubmit={submitBill}>
            <div className="card-head">
              <h2>Post Purchase Bill (GRN)</h2>
              <button type="button" className="icon-btn" onClick={() => setBillOpen(false)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body stack">
              <div className="form-grid">
                <div className="field">
                  <label>Supplier</label>
                  <select className="select" required value={billSupplierId} onChange={(e) => setBillSupplierId(e.target.value)}>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Supplier Invoice #</label>
                  <input className="input" required placeholder="e.g. INV-2026-01" value={supplierBillNo} onChange={(e) => setSupplierBillNo(e.target.value)} />
                </div>
              </div>
              {billLines.map((line, idx) => {
                const selectedProd = products.find((x) => String(x.id) === line.productId);
                const hasSecondary = Boolean(selectedProd?.secondaryUnit && (selectedProd?.conversionFactor ?? 1) > 1);
                return (
                <div key={idx} className="card card-pad stack" style={{ background: 'var(--surface-muted)' }}>
                  <div className="form-grid">
                    <div className="field">
                      <label>Product</label>
                      <select
                        className="select"
                        required
                        value={line.productId}
                        onChange={(e) => {
                          const p = products.find((x) => String(x.id) === e.target.value);
                          const next = [...billLines];
                          next[idx] = {
                            ...line,
                            productId: e.target.value,
                            unitMode: 'BASE',
                            purchaseRate: p ? String(Math.round(p.price * 0.75 * 100) / 100) : line.purchaseRate,
                            mrp: p ? String(p.mrp ?? p.price) : line.mrp,
                            sellingPrice: p ? String(p.price) : line.sellingPrice,
                          };
                          setBillLines(next);
                        }}
                      >
                        <option value="">Select product...</option>
                        {choices(line.productId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div className="field"><label>Batch #</label><input className="input" required value={line.batchNumber} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, batchNumber: e.target.value }; setBillLines(next); }} /></div>
                    {hasSecondary && selectedProd && (
                      <div className="field">
                        <label>Unit Mode</label>
                        <select
                          className="select"
                          value={line.unitMode}
                          onChange={(e) => {
                            const mode = e.target.value as 'BASE' | 'SECONDARY';
                            const cf = selectedProd.conversionFactor ?? 1;
                            const prevRate = Number(line.purchaseRate) || 0;
                            const nextRate =
                              mode === 'SECONDARY' && line.unitMode === 'BASE'
                                ? Math.round(prevRate * cf * 100) / 100
                                : mode === 'BASE' && line.unitMode === 'SECONDARY'
                                  ? Math.round((prevRate / cf) * 100) / 100
                                  : prevRate;
                            const next = [...billLines];
                            next[idx] = { ...line, unitMode: mode, purchaseRate: String(nextRate) };
                            setBillLines(next);
                          }}
                        >
                          <option value="BASE">{selectedProd.unit || 'PCS'} (Base)</option>
                          <option value="SECONDARY">{selectedProd.secondaryUnit} (×{selectedProd.conversionFactor})</option>
                        </select>
                      </div>
                    )}
                    <div className="field"><label>Qty</label><input className="input" type="number" min="1" required value={line.qty} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, qty: e.target.value }; setBillLines(next); }} /></div>
                    <div className="field"><label>Free Qty (Scheme)</label><input className="input" type="number" min="0" value={line.freeQty} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, freeQty: e.target.value }; setBillLines(next); }} /></div>
                    <div className="field"><label>Purchase Rate ({line.unitMode === 'SECONDARY' && selectedProd?.secondaryUnit ? selectedProd.secondaryUnit : selectedProd?.unit || 'unit'})</label><input className="input" type="number" step="0.01" min="0" required value={line.purchaseRate} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, purchaseRate: e.target.value }; setBillLines(next); }} /></div>
                    <div className="field"><label>Selling Price</label><input className="input" type="number" step="0.01" min="0" required value={line.sellingPrice} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, sellingPrice: e.target.value }; setBillLines(next); }} /></div>
                    <div className="field"><label>MRP</label><input className="input" type="number" step="0.01" min="0" required value={line.mrp} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, mrp: e.target.value }; setBillLines(next); }} /></div>
                    <div className="field"><label>Expiry Date (opt)</label><input className="input" type="date" value={line.expiryDate} onChange={(e) => { const next = [...billLines]; next[idx] = { ...line, expiryDate: e.target.value }; setBillLines(next); }} /></div>
                  </div>
                </div>
                );
              })}
              <div className="field"><label>Paid Now (INR)</label><input className="input" type="number" step="0.01" min="0" value={billPaid} onChange={(e) => setBillPaid(e.target.value)} /></div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setBillOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>{saving && <span className="spinner" />} Post GRN &amp; Update Stock</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

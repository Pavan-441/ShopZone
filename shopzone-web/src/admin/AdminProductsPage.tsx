import { useEffect, useState } from 'react';
import { ProductImage } from '../components/ProductImage';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, formatINR, type Product } from '../core/models';

export function AdminProductsPage() {
  const toast = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    price: '',
    imageUrl: '',
    category: '',
    sku: '',
    barcode: '',
    unit: 'pcs',
    secondaryUnit: '',
    conversionFactor: '1',
    hsnCode: '',
    gstRate: '0',
    mrp: '',
    wholesalePrice: '',
    minB2bQty: '1',
    reorderLevel: '5',
    initialStock: '0',
  });
  const [saving, setSaving] = useState(false);

  async function load() {
    const list = await api.getProducts();
    setProducts(list);
  }

  useEffect(() => {
    void load();
  }, []);

  function openModal(p: Product | 'new') {
    setEditing(p);
    if (p === 'new') {
      setForm({
        name: '',
        description: '',
        price: '',
        imageUrl: '',
        category: '',
        sku: '',
        barcode: '',
        unit: 'pcs',
        secondaryUnit: '',
        conversionFactor: '1',
        hsnCode: '',
        gstRate: '0',
        mrp: '',
        wholesalePrice: '',
        minB2bQty: '1',
        reorderLevel: '5',
        initialStock: '0',
      });
    } else {
      setForm({
        name: p.name,
        description: p.description ?? '',
        price: String(p.price),
        imageUrl: p.imageUrl ?? '',
        category: p.category ?? '',
        sku: p.sku ?? '',
        barcode: p.barcode ?? '',
        unit: p.unit ?? 'pcs',
        secondaryUnit: p.secondaryUnit ?? '',
        conversionFactor: String(p.conversionFactor ?? 1),
        hsnCode: p.hsnCode ?? '',
        gstRate: String(p.gstRate ?? 0),
        mrp: p.mrp != null ? String(p.mrp) : '',
        wholesalePrice: p.wholesalePrice != null ? String(p.wholesalePrice) : '',
        minB2bQty: String(p.minB2bQty ?? 1),
        reorderLevel: String(p.reorderLevel ?? 5),
        initialStock: String(p.availableStock ?? 0),
      });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        description: form.description,
        price: Number(form.price),
        imageUrl: form.imageUrl,
        category: form.category,
        sku: form.sku.trim() || undefined,
        barcode: form.barcode.trim() || undefined,
        unit: form.unit.trim() || 'pcs',
        secondaryUnit: form.secondaryUnit.trim() || undefined,
        conversionFactor: Math.max(1, Number(form.conversionFactor || 1)),
        hsnCode: form.hsnCode.trim() || undefined,
        gstRate: Number(form.gstRate || 0),
        mrp: form.mrp ? Number(form.mrp) : undefined,
        wholesalePrice: form.wholesalePrice ? Number(form.wholesalePrice) : editing === 'new' ? undefined : null,
        minB2bQty: form.minB2bQty ? Number(form.minB2bQty) : 1,
        reorderLevel: Number(form.reorderLevel || 0),
        ...(editing === 'new' && form.initialStock ? { initialStock: Number(form.initialStock) } : {}),
      };
      if (editing === 'new') {
        await api.createProduct(payload);
        toast.success('Product added');
      } else if (editing) {
        await api.updateProduct(editing.id, payload);
        toast.success('Product updated');
      }
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(p: Product) {
    try {
      await api.deleteProduct(p.id);
      toast.info(`${p.name} removed`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const visible = products.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Manage Products ({products.length})</h1>
        <div className="row">
          <input
            type="search"
            className="input"
            placeholder="Search products..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 220, minHeight: 38 }}
          />
          <button type="button" className="btn btn-accent" onClick={() => openModal('new')}>
            <i className="fas fa-plus" /> Add product
          </button>
        </div>
      </div>

      <section className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>Product</th><th>Category</th><th>Price</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="row">
                    <ProductImage src={p.imageUrl} alt={p.name} className="thumb" />
                    <div>
                      <div className="strong">{p.name}</div>
                      <div className="subtle">{p.description}</div>
                    </div>
                  </div>
                </td>
                <td>{p.category || '—'}</td>
                <td><strong>{formatINR(p.price)}</strong></td>
                <td>
                  <div className="row">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => openModal(p)}>Edit</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(p)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {editing && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={save}>
            <div className="card-head">
              <h2>{editing === 'new' ? 'Add product' : 'Edit product'}</h2>
              <button type="button" className="icon-btn" onClick={() => setEditing(null)}><i className="fas fa-xmark" /></button>
            </div>
            <div className="card-body form-grid">
              <div className="field span-2">
                <label>Name</label>
                <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label>Price (INR)</label>
                <input className="input" type="number" step="0.01" min="0" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
              <div className="field">
                <label>Category</label>
                <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </div>
              <div className="field">
                <label>SKU</label>
                <input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
              </div>
              <div className="field">
                <label>Barcode</label>
                <input className="input" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
              </div>
              <div className="field">
                <label>HSN Code</label>
                <input className="input" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
              </div>
              <div className="field">
                <label>GST Rate (%)</label>
                <select className="input" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })}>
                  <option value="0">0%</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
              <div className="field">
                <label>MRP (INR)</label>
                <input className="input" type="number" step="0.01" min="0" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} />
              </div>
              <div className="field">
                <label>B2B Wholesale Price (INR)</label>
                <input className="input" type="number" step="0.01" min="0" placeholder="Optional" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} />
              </div>
              <div className="field">
                <label>Min B2B Qty</label>
                <input className="input" type="number" min="1" value={form.minB2bQty} onChange={(e) => setForm({ ...form, minB2bQty: e.target.value })} />
              </div>
              <div className="field">
                <label>Unit</label>
                <input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </div>
              <div className="field">
                <label>Secondary Unit (e.g. BOX)</label>
                <input className="input" placeholder="e.g. BOX / CASE" value={form.secondaryUnit} onChange={(e) => setForm({ ...form, secondaryUnit: e.target.value })} />
              </div>
              <div className="field">
                <label>Conversion Factor</label>
                <input className="input" type="number" min="1" value={form.conversionFactor} onChange={(e) => setForm({ ...form, conversionFactor: e.target.value })} />
              </div>
              <div className="field">
                <label>Reorder Level</label>
                <input className="input" type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} />
              </div>
              {editing === 'new' && (
                <div className="field">
                  <label>Initial Stock</label>
                  <input className="input" type="number" min="0" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} />
                </div>
              )}
              <div className="field span-2">
                <label>Image URL</label>
                <input className="input" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
              </div>
              <div className="field span-2">
                <label>Description</label>
                <textarea className="textarea" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

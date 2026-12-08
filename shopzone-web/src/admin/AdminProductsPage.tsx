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
  const [form, setForm] = useState({ name: '', description: '', price: '', imageUrl: '', category: '' });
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
      setForm({ name: '', description: '', price: '', imageUrl: '', category: '' });
    } else {
      setForm({
        name: p.name,
        description: p.description ?? '',
        price: String(p.price),
        imageUrl: p.imageUrl ?? '',
        category: p.category ?? '',
      });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, price: Number(form.price) };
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

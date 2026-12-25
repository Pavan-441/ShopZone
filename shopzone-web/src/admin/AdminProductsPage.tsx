import { useEffect, useState } from 'react';
import { ProductImage } from '../components/ProductImage';
import { StockBadge } from '../components/StockBadge';
import { Switch } from '../components/Switch';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { MAX_IMAGE_BYTES, prepareImageUpload, type PreparedImage } from '../core/imageResize';
import { errorMessage, formatINR, type Product } from '../core/models';
import { PriceBreakup } from './PriceBreakup';

const isOn = (p: Product): boolean => p.enabled ?? true;

export function AdminProductsPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [products, setProducts] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [query, setQuery] = useState('');
  // Which list is shown: the products in use, or the switched-off ones.
  const [view, setView] = useState<'on' | 'off'>('on');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  // A picture picked in this form (already shrunk to fit), or a request to remove the current one. Both apply on Save.
  const [newImage, setNewImage] = useState<PreparedImage | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    price: '',
    category: '',
    sku: '',
    barcode: '',
    unit: 'pcs',
    secondaryUnit: '',
    conversionFactor: '1',
    hsnCode: '',
    gstRate: '0',
    taxInclusive: true,
    mrp: '',
    wholesalePrice: '',
    minB2bQty: '1',
    reorderLevel: '5',
    initialStock: '0',
    initialCost: '',
    showOnline: true,
  });
  const [saving, setSaving] = useState(false);
  // Products with a switch that is being saved right now.
  const [switching, setSwitching] = useState<ReadonlySet<number>>(new Set());

  async function load() {
    try {
      setProducts(await api.getAllProducts());
      setLoaded('ready');
    } catch (err) {
      toast.error(errorMessage(err));
      setLoaded((state) => (state === 'ready' ? state : 'failed'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function openModal(p: Product | 'new') {
    setEditing(p);
    setNewImage(null);
    setRemoveImage(false);
    if (p === 'new') {
      setForm({
        name: '',
        description: '',
        price: '',
        category: '',
        sku: '',
        barcode: '',
        unit: 'pcs',
        secondaryUnit: '',
        conversionFactor: '1',
        hsnCode: '',
        gstRate: '0',
        taxInclusive: true,
        mrp: '',
        wholesalePrice: '',
        minB2bQty: '1',
        reorderLevel: '5',
        initialStock: '0',
        initialCost: '',
        showOnline: true,
      });
    } else {
      setForm({
        name: p.name,
        description: p.description ?? '',
        price: String(p.price),
        category: p.category ?? '',
        sku: p.sku ?? '',
        barcode: p.barcode ?? '',
        unit: p.unit ?? 'pcs',
        secondaryUnit: p.secondaryUnit ?? '',
        conversionFactor: String(p.conversionFactor ?? 1),
        hsnCode: p.hsnCode ?? '',
        gstRate: String(p.gstRate ?? 0),
        taxInclusive: p.taxInclusive ?? true,
        mrp: p.mrp != null ? String(p.mrp) : '',
        wholesalePrice: p.wholesalePrice != null ? String(p.wholesalePrice) : '',
        minB2bQty: String(p.minB2bQty ?? 1),
        reorderLevel: String(p.reorderLevel ?? 5),
        initialStock: String(p.availableStock ?? 0),
        initialCost: '',
        showOnline: p.showOnline ?? true,
      });
    }
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setImageBusy(true);
    try {
      setNewImage(await prepareImageUpload(file));
      setRemoveImage(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setImageBusy(false);
    }
  }

  /** Runs after the product itself is saved, so a failed upload never loses the product's other changes. */
  async function applyImageChange(productId: number) {
    try {
      if (newImage) await api.uploadProductImage(productId, newImage.base64);
      else if (removeImage) await api.removeProductImage(productId);
    } catch (err) {
      toast.error(`The product was saved, but its picture was not: ${errorMessage(err)}`);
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
        category: form.category,
        sku: form.sku.trim() || undefined,
        barcode: form.barcode.trim() || undefined,
        unit: form.unit.trim() || 'pcs',
        secondaryUnit: form.secondaryUnit.trim() || undefined,
        conversionFactor: Math.max(1, Number(form.conversionFactor || 1)),
        hsnCode: form.hsnCode.trim() || undefined,
        gstRate: Number(form.gstRate || 0),
        taxInclusive: form.taxInclusive,
        // Emptied while editing means "none any more", which has to be said: left out, the API keeps the old price.
        mrp: form.mrp ? Number(form.mrp) : editing === 'new' ? undefined : null,
        wholesalePrice: form.wholesalePrice ? Number(form.wholesalePrice) : editing === 'new' ? undefined : null,
        minB2bQty: form.minB2bQty ? Number(form.minB2bQty) : 1,
        reorderLevel: Number(form.reorderLevel || 0),
        showOnline: form.showOnline,
        ...(editing === 'new' && form.initialStock ? { initialStock: Number(form.initialStock) } : {}),
        ...(editing === 'new' && form.initialCost !== '' ? { initialCost: Number(form.initialCost) } : {}),
      };
      const saved = editing === 'new' ? await api.createProduct(payload) : editing ? await api.updateProduct(editing.id, payload) : null;
      toast.success(editing === 'new' ? 'Product added' : 'Product updated');
      if (saved) await applyImageChange(saved.id);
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

  /** Saves one switch at once: shows the new position straight away, and goes back if the API refuses it. */
  async function flip(p: Product, name: 'enabled' | 'showOnline', on: boolean) {
    const show = (value: boolean) =>
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, [name]: value } : x)));
    setSwitching((ids) => new Set(ids).add(p.id));
    show(on);
    try {
      if (name === 'showOnline') {
        await api.setProductOnline(p.id, on);
        toast.success(on ? `${p.name} is now in the online store` : `${p.name} is hidden from the online store`);
      } else {
        await api.setProductEnabled(p.id, on);
        // The row leaves this list, so the way back comes with the message.
        toast.success(
          on ? `${p.name} is switched on again` : `${p.name} is switched off and out of every list`,
          on ? undefined : { label: 'Undo', run: () => void flip(p, 'enabled', true) },
        );
      }
    } catch (err) {
      show(!on);
      toast.error(errorMessage(err));
    } finally {
      setSwitching((ids) => new Set([...ids].filter((id) => id !== p.id)));
    }
  }

  const matching = products.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const lists = { on: matching.filter(isOn), off: matching.filter((p) => !isOn(p)) };
  const visible = lists[view];

  /** Why the list is empty. */
  function emptyText(): string {
    if (loaded === 'loading') return 'Loading products…';
    if (loaded === 'failed') return 'The products could not be loaded. Reload the page to try again.';
    if (query.trim()) return `No ${view === 'on' ? 'active' : 'switched-off'} product matches "${query.trim()}".`;
    return view === 'on' ? 'No active products yet.' : 'Nothing is switched off.';
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Manage Products ({products.filter(isOn).length})</h1>
          <p>Switch Active off to take a product out of every list without deleting it.</p>
        </div>
        <div className="row wrap">
          <input
            type="search"
            className="input"
            placeholder="Search products..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 220, minHeight: 38 }}
          />
          {can('product.create') && (
            <button type="button" className="btn btn-accent" onClick={() => openModal('new')}>
              <i className="fas fa-plus" /> Add product
            </button>
          )}
        </div>
      </div>

      <section className="card">
        <div className="tabs" style={{ padding: '0 14px' }}>
          <button type="button" className={`tab ${view === 'on' ? 'active' : ''}`} onClick={() => setView('on')}>
            Active ({lists.on.length})
          </button>
          <button type="button" className={`tab ${view === 'off' ? 'active' : ''}`} onClick={() => setView('off')}>
            Switched off ({lists.off.length})
          </button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Active</th>
                {view === 'on' && <th>Online</th>}
                <th>Actions</th>
              </tr>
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
                  <td>
                    <strong>{formatINR(p.price)}</strong>
                    <div className="subtle" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                      GST {p.gstRate ?? 0}% ({p.taxInclusive === false ? 'Excl.' : 'Incl.'})
                      {p.mrp != null && p.mrp > 0 && <div>MRP {formatINR(p.mrp)}</div>}
                      {p.wholesalePrice != null && (
                        <div>
                          Wholesale {formatINR(p.wholesalePrice)}
                          {(p.minB2bQty ?? 1) > 1 && ` (${p.minB2bQty}+)`}
                        </div>
                      )}
                    </div>
                  </td>
                  <td><StockBadge product={p} /></td>
                  <td>
                    <Switch
                      on={isOn(p)}
                      label={`Sell ${p.name}`}
                      title={isOn(p) ? 'In use. Switch off to take it out of every list.' : 'Switched off. Switch on to sell it again.'}
                      disabled={!can('product.update') || switching.has(p.id)}
                      onChange={(on) => flip(p, 'enabled', on)}
                    />
                  </td>
                  {view === 'on' && (
                    <td>
                      <Switch
                        on={p.showOnline ?? true}
                        label={`Show ${p.name} in the online store`}
                        title={(p.showOnline ?? true) ? 'Shown in the online store' : 'Hidden from the online store'}
                        disabled={!can('product.update') || switching.has(p.id)}
                        onChange={(on) => flip(p, 'showOnline', on)}
                      />
                    </td>
                  )}
                  <td>
                    <div className="row">
                      {can('product.update') && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openModal(p)}>Edit</button>
                      )}
                      {can('product.delete') && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(p)}>Delete</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">{emptyText()}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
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
                {(() => {
                  const standardSlabs = ['0', '5', '12', '18', '28'];
                  const isStandard = standardSlabs.includes(String(form.gstRate));
                  return (
                    <div className="stack" style={{ gap: 6 }}>
                      <select
                        className="input"
                        value={isStandard ? String(form.gstRate) : 'custom'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm({ ...form, gstRate: val === 'custom' ? '' : val });
                        }}
                      >
                        <option value="0">0% (Exempt / Nil)</option>
                        <option value="5">5%</option>
                        <option value="12">12%</option>
                        <option value="18">18%</option>
                        <option value="28">28%</option>
                        <option value="custom">Custom %</option>
                      </select>
                      {!isStandard && (
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          placeholder="Enter custom GST %"
                          value={form.gstRate}
                          onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="field">
                <label>Tax Calculation</label>
                <select
                  className="input"
                  value={form.taxInclusive ? 'inclusive' : 'exclusive'}
                  onChange={(e) => setForm({ ...form, taxInclusive: e.target.value === 'inclusive' })}
                >
                  <option value="inclusive">Tax Inclusive (Price includes GST)</option>
                  <option value="exclusive">Tax Exclusive (+ GST on top)</option>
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
              {Number(form.price) > 0 && (
                <PriceBreakup
                  price={Number(form.price)}
                  mrp={Number(form.mrp) || 0}
                  wholesalePrice={Number(form.wholesalePrice) || 0}
                  minB2bQty={Number(form.minB2bQty) || 1}
                  gstRate={Number(form.gstRate) || 0}
                  taxInclusive={form.taxInclusive}
                />
              )}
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
                <>
                  <div className="field">
                    <label>Initial Stock</label>
                    <input className="input" type="number" min="0" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>Opening Cost / Purchase Rate (INR)</label>
                    <input className="input" type="number" step="0.01" min="0" placeholder="e.g. 30" value={form.initialCost} onChange={(e) => setForm({ ...form, initialCost: e.target.value })} />
                  </div>
                </>
              )}
              <div className="field span-2">
                <label>Picture (JPEG, PNG or WebP, up to {Math.round(MAX_IMAGE_BYTES / 1024)} KB)</label>
                <div className="row" style={{ gap: 12, alignItems: 'center' }}>
                  {newImage ? (
                    <img src={newImage.previewUrl} alt="New product" className="thumb" style={{ width: 72, height: 72, objectFit: 'cover' }} />
                  ) : (
                    <ProductImage
                      src={removeImage || editing === 'new' ? '' : editing?.imageUrl}
                      alt="Current product"
                      className="thumb"
                      style={{ width: 72, height: 72, objectFit: 'cover' }}
                    />
                  )}
                  <div className="stack" style={{ gap: 6 }}>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={imageBusy || !can('productPicture.update')}
                      onChange={(e) => {
                        void pickImage(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <div className="subtle" style={{ fontSize: '0.8rem' }}>
                      {imageBusy
                        ? 'Shrinking the picture…'
                        : newImage
                          ? `Ready: ${Math.ceil(newImage.sizeBytes / 1024)} KB. It is shrunk automatically, and uploaded when you press Save.`
                          : removeImage
                            ? 'The picture will be removed when you press Save.'
                            : 'Any photo works: it is shrunk to fit automatically.'}
                    </div>
                    {(newImage || (can('productPicture.delete') && editing !== 'new' && editing?.imageUrl && !removeImage)) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          if (newImage) setNewImage(null);
                          else setRemoveImage(true);
                        }}
                      >
                        {newImage ? 'Discard new picture' : 'Remove picture'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="field span-2">
                <label>Description</label>
                <textarea className="textarea" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <label className="span-2 row" style={{ gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.showOnline} onChange={(e) => setForm({ ...form, showOnline: e.target.checked })} />
                <span>Show in online store <span className="subtle">(it can always be sold at the counter)</span></span>
              </label>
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

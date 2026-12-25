import { useState, type RefObject } from 'react';
import { ProductImage } from '../../components/ProductImage';
import { useLang } from '../../context/LanguageContext';
import { formatINR, type Product } from '../../core/models';
import type { PosBillState } from './usePosBill';

interface Props {
  bill: PosBillState;
  results: Product[];
  query: string;
  onQueryChange: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
}

/** Product search and barcode box, with the results as photo tiles or a list. */
export function CatalogPanel({ bill, results, query, onQueryChange, searchRef }: Props) {
  const { t } = useLang();
  const { addProduct, computeEffectiveRate, selectedCustomer } = bill;
  const [catalogView, setCatalogView] = useState<'tiles' | 'list'>('tiles');

  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <h3>Scan Barcode / Search Product</h3>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${catalogView === 'tiles' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setCatalogView('tiles')}
            >
              <i className="fas fa-grip" /> {t('pos.photoTiles')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${catalogView === 'list' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setCatalogView('list')}
            >
              <i className="fas fa-list" /> {t('pos.listView')}
            </button>
            <span className="subtle">[F2]</span>
          </div>
        </div>
        <div className="card-body stack">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (results.length > 0) {
                addProduct(results[0]);
                onQueryChange('');
              }
            }}
          >
            <input
              ref={searchRef}
              className="input"
              placeholder="Scan barcode, enter SKU, or type product name + Enter..."
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
            />
          </form>
          {catalogView === 'tiles' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))', gap: 10 }}>
              {results.map((p) => {
                const out = (p.availableStock ?? 0) <= 0;
                const displayPrice = computeEffectiveRate(p, 1, 'BASE');
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-disabled={out}
                    onClick={() => addProduct(p)}
                    className="card"
                    style={{
                      padding: 10,
                      textAlign: 'left',
                      cursor: out ? 'not-allowed' : 'pointer',
                      opacity: out ? 0.55 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      border: '1px solid var(--border)',
                      background: '#fff',
                    }}
                  >
                    <div style={{ position: 'relative', width: '100%', height: 88, borderRadius: 'var(--radius-sm)', overflow: 'hidden', background: '#f8fafc' }}>
                      <ProductImage
                        src={p.imageUrl}
                        alt={p.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <span
                        className={`badge ${out ? 'danger' : 'success'}`}
                        style={{ position: 'absolute', top: 4, right: 4, fontSize: '0.7rem' }}
                      >
                        {p.availableStock ?? 0}
                      </span>
                    </div>
                    <div className="strong" style={{ fontSize: '0.86rem', lineHeight: 1.25 }}>{p.name}</div>
                    <div className="spread" style={{ marginTop: 'auto', fontSize: '0.84rem' }}>
                      <strong style={{ color: 'var(--navy-900)' }}>{formatINR(displayPrice)}</strong>
                      {p.wholesalePrice != null && selectedCustomer != null && selectedCustomer.role !== 'B2B_BUYER' && (
                        <span className="subtle" style={{ fontSize: '0.72rem' }}>W: {formatINR(p.wholesalePrice)}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Product</th><th>SKU / Barcode</th><th>Stock</th><th>Price</th><th /></tr>
                </thead>
                <tbody>
                  {results.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td>
                      <td className="subtle">{p.sku || '—'} {p.barcode ? `/ ${p.barcode}` : ''}</td>
                      <td>
                        <span className={`badge ${(p.availableStock ?? 0) > 0 ? 'success' : 'danger'}`}>
                          {p.availableStock ?? 0}
                        </span>
                      </td>
                      <td>{formatINR(computeEffectiveRate(p, 1, 'BASE'))}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          aria-disabled={(p.availableStock ?? 0) <= 0}
                          style={(p.availableStock ?? 0) <= 0 ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                          onClick={() => addProduct(p)}
                        >
                          + Add
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

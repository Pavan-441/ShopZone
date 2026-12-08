import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard';
import { api } from '../core/api';
import type { Product } from '../core/models';

export function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'relevance';

  useEffect(() => {
    api
      .getProducts()
      .then(setProducts)
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean) as string[])),
    [products],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = products.filter((p) => {
      if (category && p.category !== category) return false;
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        (p.description ?? '').toLowerCase().includes(query) ||
        (p.category ?? '').toLowerCase().includes(query)
      );
    });
    if (sort === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sort === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [products, q, category, sort]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  return (
    <div className="container page stack">
      <div className="page-head">
        <div>
          <h1>{category || 'All products'}</h1>
          <p>{filtered.length} product{filtered.length === 1 ? '' : 's'} available</p>
        </div>
        <div className="row wrap">
          <input
            type="search"
            className="input"
            placeholder="Filter by name..."
            value={q}
            onChange={(e) => updateParam('q', e.target.value)}
            style={{ width: 220, minHeight: 38 }}
          />
          <select
            className="select"
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            style={{ width: 180, minHeight: 38 }}
          >
            <option value="relevance">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name">Name: A to Z</option>
          </select>
        </div>
      </div>

      <div className="chips">
        <button type="button" className={`chip ${!category ? 'active' : ''}`} onClick={() => updateParam('category', '')}>
          All
        </button>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            className={`chip ${category === c ? 'active' : ''}`}
            onClick={() => updateParam('category', c)}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="product-grid">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="skeleton" style={{ height: 270 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon"><i className="fas fa-magnifying-glass" /></div>
          <h2>No products match your search</h2>
          <p>Try clearing your filters or searching for something else.</p>
          <button type="button" className="btn btn-primary" onClick={() => setParams({})}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="product-grid">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}

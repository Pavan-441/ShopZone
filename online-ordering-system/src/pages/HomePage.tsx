import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProductRail } from '../components/ProductRail';
import { useSettings } from '../context/SettingsContext';
import { api, resolveImageUrl } from '../core/api';
import { categoryIcon, formatINR, type ClearanceDeal, type Product } from '../core/models';
import { eitherOf, paymentMethods } from '../core/storeBrand';
import { useStorePath } from '../core/storefront';

export function HomePage() {
  const pLink = useStorePath();
  const { settings } = useSettings();
  const [products, setProducts] = useState<Product[]>([]);
  const [clearanceDeals, setClearanceDeals] = useState<ClearanceDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    api
      .getProducts()
      .then(setProducts)
      .catch(() => setError('Could not load products from the server.'))
      .finally(() => setLoading(false));
    api.getClearanceDeals().then(setClearanceDeals).catch(() => {});
  }, []);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (!p.category) continue;
      map.set(p.category, (map.get(p.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [products]);

  const slides = useMemo(() => {
    const [first, second] = categories;
    const payBy = paymentMethods(settings);
    return [
      {
        title: 'Everyday essentials, delivered free',
        text: 'Groceries, snacks and personal care from brands you trust — straight to your door.',
        cta: 'Start shopping',
        link: pLink('/products'),
        theme: 'photo' as const,
      },
      {
        title: first ? `Stock up on ${first.name}` : 'Stock up for the week',
        text: 'Fill your pantry in a few taps and pay the way you like.',
        cta: first ? `Shop ${first.name}` : 'Browse products',
        link: first ? `${pLink('/products')}?category=${encodeURIComponent(first.name)}` : pLink('/products'),
        theme: 'orange' as const,
      },
      {
        title: payBy.length > 1 ? 'Pay on delivery, or online' : 'Pay when it arrives',
        text: `${second ? `Try our ${second.name} range. ` : ''}Pay by ${eitherOf(payBy)}.`,
        cta: 'Explore deals',
        link: `${pLink('/products')}?sort=price_asc`,
        theme: 'blue' as const,
      },
    ];
  }, [categories, settings]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActive((a) => (a + 1) % slides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [paused, slides.length]);

  const bestValue = useMemo(
    () => [...products].filter((p) => p.price <= 50).sort((a, b) => a.price - b.price).slice(0, 12),
    [products],
  );

  const recentlyViewed = useMemo(() => {
    try {
      const raw = localStorage.getItem('recently_viewed');
      const seen = raw ? (JSON.parse(raw) as Product[]) : [];
      // The browser keeps old copies, so show today's version and drop what the store no longer sells online.
      const current = new Map(products.map((p) => [p.id, p]));
      return seen.flatMap((p) => current.get(p.id) ?? []);
    } catch {
      return [];
    }
  }, [products]);

  const categoryRails = useMemo(
    () =>
      categories
        .filter((c) => c.count >= 2)
        .slice(0, 4)
        .map((c) => ({ name: c.name, products: products.filter((p) => p.category === c.name) })),
    [categories, products],
  );

  return (
    <div className="container page sz-home">
      <section
        className="sz-hero"
        aria-roledescription="carousel"
        aria-label="Featured offers"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {slides.map((s, i) => (
          <div
            key={s.title}
            className={`sz-slide ${s.theme} ${i === active ? 'active' : ''}`}
            aria-hidden={i !== active}
          >
            <div className="sz-slide-copy">
              <h1>{s.title}</h1>
              <p>{s.text}</p>
              <Link className="btn btn-accent btn-lg" to={s.link} tabIndex={i === active ? 0 : -1}>
                {s.cta} <i className="fas fa-arrow-right" />
              </Link>
            </div>
            {s.theme !== 'photo' && (
              <i className={`fas sz-art ${s.theme === 'orange' ? 'fa-basket-shopping' : 'fa-wallet'}`} aria-hidden="true" />
            )}
          </div>
        ))}
        <button
          type="button"
          className="sz-hero-nav prev"
          onClick={() => setActive((a) => (a - 1 + slides.length) % slides.length)}
          aria-label="Previous slide"
        >
          <i className="fas fa-chevron-left" />
        </button>
        <button
          type="button"
          className="sz-hero-nav next"
          onClick={() => setActive((a) => (a + 1) % slides.length)}
          aria-label="Next slide"
        >
          <i className="fas fa-chevron-right" />
        </button>
        <div className="sz-dots">
          {slides.map((s, i) => (
            <button
              key={s.title}
              type="button"
              className={i === active ? 'on' : ''}
              onClick={() => setActive(i)}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
      </section>

      {categories.length > 0 && (
        <section className="card sz-cat-strip" aria-label="Shop by category">
          {categories.map((c) => (
            <Link key={c.name} className="sz-cat-tile" to={`${pLink('/products')}?category=${encodeURIComponent(c.name)}`}>
              <span className="sz-cat-icon"><i className={`fas ${categoryIcon(c.name)}`} /></span>
              <span className="sz-cat-name">{c.name}</span>
              <span className="subtle">{c.count} item{c.count === 1 ? '' : 's'}</span>
            </Link>
          ))}
        </section>
      )}

      {error && products.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon"><i className="fas fa-plug-circle-exclamation" /></div>
          <h2>We’re having trouble loading the store</h2>
          <p>{error}</p>
        </div>
      ) : loading ? (
        <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, padding: 20 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="skeleton" style={{ height: 280 }} />
          ))}
        </div>
      ) : (
        <>
          {clearanceDeals.length > 0 && (
            <section className="card card-pad stack" style={{ gap: 14, borderColor: 'var(--orange-500)' }}>
              <div className="spread">
                <div>
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-bolt" style={{ color: 'var(--orange-500)' }} />
                    Fresh Deals (Expiry Rescue)
                  </h2>
                  <p className="subtle">Near-expiry essentials at steep markdowns — grab them while stock lasts</p>
                </div>
                <span className="badge warning">{clearanceDeals.length} deal{clearanceDeals.length === 1 ? '' : 's'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
                {clearanceDeals.map((d) => (
                  <Link
                    key={d.batchId}
                    to={pLink(`/products/${d.productId}`)}
                    className="card card-pad stack"
                    style={{ gap: 8, color: 'var(--text)', textDecoration: 'none', position: 'relative' }}
                  >
                    <span
                      className="badge danger"
                      style={{ position: 'absolute', top: 10, right: 10 }}
                    >
                      {d.clearanceDiscountPct}% OFF
                    </span>
                    {d.imageUrl ? (
                      <img
                        src={resolveImageUrl(d.imageUrl)}
                        alt={d.name}
                        style={{ width: '100%', height: 120, objectFit: 'contain', borderRadius: 'var(--radius-sm)' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: 120,
                          display: 'grid',
                          placeItems: 'center',
                          background: 'var(--bg)',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <i className="fas fa-tag fa-2x muted" />
                      </div>
                    )}
                    <div className="strong" style={{ lineHeight: 1.3 }}>{d.name}</div>
                    <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
                      <strong style={{ color: 'var(--orange-600, #ea580c)', fontSize: '1.05rem' }}>
                        {formatINR(d.clearancePrice)}
                      </strong>
                      <span className="subtle" style={{ textDecoration: 'line-through' }}>
                        {formatINR(d.originalPrice)}
                      </span>
                    </div>
                    <div className="spread subtle" style={{ fontSize: '0.8rem' }}>
                      <span>{d.expiryDate ? `Exp: ${new Date(d.expiryDate).toLocaleDateString('en-IN')}` : 'Limited batch'}</span>
                      <span>{d.availableQty} left</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {bestValue.length > 0 && (
            <ProductRail
              title="Best value under ₹50"
              subtitle="Everyday picks that are easy on the wallet"
              products={bestValue}
              link={pLink('/products?sort=price_asc')}
            />
          )}

          {recentlyViewed.length > 0 && (
            <ProductRail
              title="Recently viewed"
              subtitle="Pick up where you left off"
              products={recentlyViewed}
            />
          )}

          {categoryRails.map((rail) => (
            <ProductRail
              key={rail.name}
              title={rail.name}
              products={rail.products}
              link={`${pLink('/products')}?category=${encodeURIComponent(rail.name)}`}
            />
          ))}
        </>
      )}

      <section className="card sz-promo">
        <div>
          <h2>Need help with an order?</h2>
          <p className="muted" style={{ marginTop: 4 }}>
            Track deliveries, read our FAQ, or talk to us — we usually reply within a working day.
          </p>
        </div>
        <div className="row">
          <Link className="btn btn-outline" to={pLink('/help')}>Visit Help Center</Link>
          <Link className="btn btn-primary" to={pLink('/orders')}>Track my orders</Link>
        </div>
      </section>
    </div>
  );
}

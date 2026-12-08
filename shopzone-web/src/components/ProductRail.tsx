import { useRef } from 'react';
import { Link } from 'react-router-dom';
import type { Product } from '../core/models';
import { ProductCard } from './ProductCard';

export function ProductRail({
  title,
  subtitle,
  products,
  link,
}: {
  title: string;
  subtitle?: string;
  products: Product[];
  link?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  function scroll(dir: number) {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  return (
    <section className="card sz-rail">
      <div className="card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="subtle">{subtitle}</p>}
        </div>
        <div className="row">
          {link && (
            <Link className="btn btn-primary btn-sm" to={link}>
              View all
            </Link>
          )}
          <button type="button" className="icon-btn" onClick={() => scroll(-1)} aria-label="Scroll left">
            <i className="fas fa-chevron-left" />
          </button>
          <button type="button" className="icon-btn" onClick={() => scroll(1)} aria-label="Scroll right">
            <i className="fas fa-chevron-right" />
          </button>
        </div>
      </div>
      <div className="sz-rail-track" ref={trackRef}>
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

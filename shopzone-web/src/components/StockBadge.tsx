import type { Product } from '../core/models';
import { stockLevel, type StockLevel } from '../core/stock';
import './StockBadge.css';

const LEVEL_NAME: Record<StockLevel, string> = { in: 'In stock', low: 'Low stock', out: 'Out of stock' };

interface Props {
  product: Pick<Product, 'availableStock' | 'reorderLevel'>;
  /** Only the number, for a corner of a photo tile. */
  compact?: boolean;
}

/** How many are left: green when there is plenty, orange at or under the reorder level, red when there are none. */
export function StockBadge({ product, compact = false }: Props) {
  const left = product.availableStock ?? 0;
  const level = stockLevel(left, product.reorderLevel ?? 0);
  const full = `${LEVEL_NAME[level]}: ${left} left`;
  if (compact) {
    return <span className={`stock-badge ${level}`} role="img" aria-label={full} title={full}>{left}</span>;
  }
  return (
    <span className={`stock-badge ${level}`} title={full}>
      {level === 'in' ? left : level === 'low' ? `Low: ${left}` : 'Out of stock'}
    </span>
  );
}

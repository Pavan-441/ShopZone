import { splitGst } from '../core/gst';
import { formatINR } from '../core/models';

interface Props {
  price: number;
  /** 0 when the product has none. */
  mrp: number;
  /** 0 when the product has none. */
  wholesalePrice: number;
  minB2bQty: number;
  gstRate: number;
  /** Whether the selling and wholesale prices already hold the GST. MRP always does. */
  taxInclusive: boolean;
}

/** What each kind of customer pays for one piece, and how much of that is GST, updated as the form is filled in. */
export function PriceBreakup({ price, mrp, wholesalePrice, minB2bQty, gstRate, taxInclusive }: Props) {
  const selling = splitGst(price, gstRate, taxInclusive);
  const rows = [
    mrp > 0 ? { name: 'Cash sale (MRP)', ...splitGst(mrp, gstRate, true) } : { name: 'Cash sale', ...selling },
    { name: 'Saved customer', ...selling },
    ...(wholesalePrice > 0
      ? [{ name: minB2bQty > 1 ? `Wholesale, or ${minB2bQty}+ pieces` : 'Wholesale', ...splitGst(wholesalePrice, gstRate, taxInclusive) }]
      : []),
  ];
  return (
    <div className="span-2" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface-muted)' }}>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '0.85rem' }}>
          <thead>
            <tr><th>One piece</th><th>Before GST</th><th>GST {gstRate}%</th><th>Customer pays</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td>{formatINR(row.taxable)}</td>
                <td>{formatINR(row.tax)}</td>
                <td><strong>{formatINR(row.total)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mrp > 0 && mrp < selling.total && (
        <p style={{ margin: 0, padding: '8px 14px', color: 'var(--danger)', fontSize: '0.85rem' }}>
          The MRP is lower than the selling price with GST ({formatINR(selling.total)}). A cash sale would cost less than a sale to a
          saved customer, so please check it.
        </p>
      )}
    </div>
  );
}

import { formatINR } from '../../core/models';
import { gstNote } from './billing';
import type { UnitMode } from './types';
import type { PosBillState } from './usePosBill';

/** The items on the bill, with rate, unit, quantity, GST and any offer. */
export function BillLines({ bill }: { bill: PosBillState }) {
  const {
    lines,
    setLines,
    selectedCustomer,
    lineTaxes,
    offerFor,
    computeEffectiveRate,
    updateLinePrice,
    updateQty,
  } = bill;

  if (lines.length === 0) return <p className="muted">Scan or add products from the left to start billing.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {lines.map((l, lineIdx) => (
        <div key={l.product.id} className="stack" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8, gap: 6 }}>
          <div className="spread" style={{ gap: 8 }}>
            <div className="strong">{l.product.name}</div>
            <strong style={{ whiteSpace: 'nowrap' }}>{formatINR(l.unitPrice * l.qty)}</strong>
          </div>
          <div className="row wrap" style={{ gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
              <span className="subtle">Rate ₹</span>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input"
                style={{ width: 72, minHeight: 28, padding: '2px 6px', fontSize: '0.85rem' }}
                value={l.unitPrice}
                onChange={(e) => updateLinePrice(l.product.id, Number(e.target.value))}
              />
              {lineTaxes[lineIdx] && lineTaxes[lineIdx].rate > 0 && (
                <span className="subtle" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                  {lineTaxes[lineIdx].inclusive ? 'incl.' : '+'} GST {lineTaxes[lineIdx].rate}%:{' '}
                  {formatINR(lineTaxes[lineIdx].tax)}
                </span>
              )}
              {(offerFor(lineIdx)?.offerDiscount ?? 0) > 0 && (
                <span className="badge success" style={{ fontSize: '0.75rem' }}>
                  {offerFor(lineIdx)?.offerLabel}: −{formatINR(offerFor(lineIdx)?.offerDiscount ?? 0)}
                </span>
              )}
              {l.product.wholesalePrice != null && selectedCustomer != null && (
                <span
                  className={
                    l.unitPrice <= l.product.wholesalePrice * (l.unitMode === 'SECONDARY' ? (l.product.conversionFactor ?? 1) : 1)
                      ? 'badge success'
                      : 'subtle'
                  }
                  style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                >
                  {(l.product.minB2bQty ?? 1) > 1 &&
                  l.qty * (l.unitMode === 'SECONDARY' ? (l.product.conversionFactor ?? 1) : 1) >= (l.product.minB2bQty ?? 1)
                    ? `Bulk ${l.product.minB2bQty}+: ${formatINR(l.product.wholesalePrice)}/pc`
                    : `W: ${formatINR(l.product.wholesalePrice)}`}
                  {gstNote(l.product)}
                </span>
              )}
              {l.product.secondaryUnit && (l.product.conversionFactor ?? 1) > 1 && (
                <select
                  className="input"
                  style={{ width: 'auto', minHeight: 28, padding: '2px 6px', fontSize: '0.8rem' }}
                  value={l.unitMode ?? 'BASE'}
                  onChange={(e) => {
                    const nextMode = e.target.value as UnitMode;
                    setLines((prev) =>
                      prev.map((x) =>
                        x.product.id === l.product.id
                          ? {
                              ...x,
                              unitMode: nextMode,
                              unitPrice: computeEffectiveRate(x.product, x.qty, nextMode),
                            }
                          : x,
                      ),
                    );
                  }}
                >
                  <option value="BASE">{l.product.unit || 'PCS'}</option>
                  <option value="SECONDARY">{l.product.secondaryUnit} (×{l.product.conversionFactor})</option>
                </select>
              )}
            </div>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => updateQty(l.product.id, -1)}>-</button>
              <strong style={{ minWidth: 22, textAlign: 'center' }}>{l.qty}</strong>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => updateQty(l.product.id, 1)}>+</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

import { formatINR, type PosBill } from '../../core/models';

interface Props {
  bills: PosBill[];
  /** Kept by the page, so the search is still there when the window is opened again. */
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onPrint: (bill: PosBill) => void;
  /** Recall a held bill, or edit a completed one while its shift is open. */
  onOpen: (bill: PosBill) => void;
  onExchange: (bill: PosBill) => void;
  onVoid: (bill: PosBill) => void;
}

export function RecentBillsModal({ bills, query, onQueryChange, onClose, onPrint, onOpen, onExchange, onVoid }: Props) {
  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true" aria-label="Recent POS bills">
      <div className="modal" style={{ maxWidth: 860, width: '100%' }}>
        <div className="card-head">
          <h2 style={{ margin: 0 }}>Recent POS bills</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>
        <div className="card-body stack" style={{ gap: 10 }}>
          <input
            className="input"
            autoFocus
            placeholder="Search by bill number or customer"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
          />
          <div className="table-wrap" style={{ maxHeight: '60vh', overflow: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>Bill No.</th><th>Customer</th><th>Status</th><th>Total</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {bills
                  .filter((b) => {
                    const q = query.trim().toLowerCase();
                    return !q || b.billNumber.toLowerCase().includes(q) || (b.customerName ?? '').toLowerCase().includes(q);
                  })
                  .slice(0, 50)
                  .map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.billNumber}</strong></td>
                      <td>{b.customerName || 'Walk-in'}</td>
                      <td>
                        <span className={`badge ${b.status === 'COMPLETED' ? 'success' : b.status === 'HELD' ? 'warning' : 'danger'}`}>
                          {b.status}
                        </span>
                      </td>
                      <td>{formatINR(b.totalAmount)}</td>
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPrint(b)}>Print</button>
                          {(b.status === 'HELD' || (b.status === 'COMPLETED' && b.shift?.status === 'OPEN')) && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen(b)}>{b.status === 'HELD' ? 'Recall' : 'Edit'}</button>
                          )}
                          {b.status === 'COMPLETED' && (
                            <>
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => onExchange(b)}>Exchange</button>
                              <button type="button" className="btn btn-danger btn-sm" onClick={() => onVoid(b)}>Void</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                {bills.length === 0 && (
                  <tr><td colSpan={5} className="muted">No POS bills yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

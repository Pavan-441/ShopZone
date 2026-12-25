import { useSettings } from '../../context/SettingsContext';
import { formatINR, type PosBill } from '../../core/models';

export type BillsView = 'all' | 'held';

interface Props {
  bills: PosBill[];
  /** Every held bill, also one too old to be among the recent `bills`. */
  heldBills: PosBill[];
  view: BillsView;
  onViewChange: (view: BillsView) => void;
  /** Kept by the page, so the search is still there when the window is opened again. */
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onPrint: (bill: PosBill) => void;
  /** Recall a held bill, or edit a completed one while its shift is open. */
  onOpen: (bill: PosBill) => void;
  onExchange: (bill: PosBill) => void;
  /** Cancel a completed bill, or throw away a held one. */
  onVoid: (bill: PosBill) => void;
}

/** The counter's bills, opened from the buttons at the top of the page so they never take room on the page itself. */
export function RecentBillsModal({
  bills,
  heldBills,
  view,
  onViewChange,
  query,
  onQueryChange,
  onClose,
  onPrint,
  onOpen,
  onExchange,
  onVoid,
}: Props) {
  const { can } = useSettings();
  const listed = view === 'held' ? heldBills : bills;
  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true" aria-label="Recent POS bills">
      <div className="modal" style={{ maxWidth: 860, width: '100%' }}>
        <div className="card-head">
          <h2 style={{ margin: 0 }}>Recent POS bills</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>
        <div className="tabs" style={{ padding: '0 14px' }}>
          <button type="button" className={`tab ${view === 'all' ? 'active' : ''}`} onClick={() => onViewChange('all')}>
            All bills
          </button>
          <button type="button" className={`tab ${view === 'held' ? 'active' : ''}`} onClick={() => onViewChange('held')}>
            Held ({heldBills.length})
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
                {listed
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
                          {((b.status === 'HELD' && can('posBill.create')) ||
                            (b.status === 'COMPLETED' && b.shift?.status === 'OPEN' && can('posBill.update'))) && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen(b)}>{b.status === 'HELD' ? 'Recall' : 'Edit'}</button>
                          )}
                          {b.status === 'HELD' && can('posBill.create') && (
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => onVoid(b)}>Discard</button>
                          )}
                          {b.status === 'COMPLETED' && can('posExchange.create') && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => onExchange(b)}>Exchange</button>
                          )}
                          {b.status === 'COMPLETED' && can('posBill.authorize') && (
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => onVoid(b)}>Void</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                {listed.length === 0 && (
                  <tr><td colSpan={5} className="muted">{view === 'held' ? 'No bills on hold.' : 'No POS bills yet.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

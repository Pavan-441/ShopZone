import { useLang } from '../../context/LanguageContext';
import { formatINR, type PosCustomerProfile } from '../../core/models';
import type { PosBillState } from './usePosBill';

interface Props {
  bill: PosBillState;
  onNew: () => void;
  onEdit: (customer: PosCustomerProfile) => void;
}

/** Walk-in sale, or a saved shop or customer whose prices and khata apply. */
export function CustomerPicker({ bill, onNew, onEdit }: Props) {
  const { t } = useLang();
  const {
    setLines,
    customerMode,
    setCustomerMode,
    selectedCustomer,
    custQuery,
    setCustQuery,
    custResults,
    computeEffectiveRate,
    selectCustomerProfile,
  } = bill;

  return (
    <div className="stack" style={{ gap: 8, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
      <div className="row" style={{ gap: 6 }}>
        <button
          type="button"
          className={`btn btn-sm grow ${customerMode === 'walkin' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => {
            setCustomerMode('walkin');
            selectCustomerProfile(null, 'walkin');
          }}
        >
          {t('pos.walkin')}
        </button>
        <button
          type="button"
          className={`btn btn-sm grow ${customerMode === 'profile' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => {
            setCustomerMode('profile');
            setLines((prev) =>
              prev.map((l) => ({
                ...l,
                unitPrice: computeEffectiveRate(l.product, l.qty, l.unitMode ?? 'BASE', selectedCustomer, 'profile'),
              })),
            );
          }}
        >
          {t('pos.wholesale')}
        </button>
        <button
          type="button"
          className="btn btn-accent btn-sm"
          onClick={onNew}
        >
          + New
        </button>
      </div>
      {customerMode === 'profile' && (
        selectedCustomer ? (
          <div className="spread" style={{ background: 'var(--blue-50)', padding: '8px 10px', borderRadius: 'var(--radius)', border: '1px solid var(--blue-500)' }}>
            <div>
              <div className="strong">
                {selectedCustomer.businessName || selectedCustomer.name}{' '}
                <span className="badge info">{selectedCustomer.role === 'B2B_BUYER' ? 'Wholesale' : 'Regular'}</span>
              </div>
              <div className="subtle">
                {selectedCustomer.phone}{selectedCustomer.gstin ? ` · GSTIN ${selectedCustomer.gstin}` : ''} · Baaki: {formatINR(selectedCustomer.currentBalance)}
              </div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onEdit(selectedCustomer)}
              >
                Edit
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => selectCustomerProfile(null)}>Change</button>
            </div>
          </div>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            <input
              className="input"
              placeholder="Search shop name, owner, or mobile..."
              value={custQuery}
              onChange={(e) => setCustQuery(e.target.value)}
            />
            {custResults.length > 0 && (
              <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                {custResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="spread"
                    style={{ width: '100%', padding: '7px 10px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => selectCustomerProfile(c)}
                  >
                    <span>
                      <strong>{c.businessName || c.name}</strong>{' '}
                      <span className="subtle">({c.phone || 'no phone'})</span>
                    </span>
                    <span className="badge info">{c.role === 'B2B_BUYER' ? 'Wholesale' : 'Small Shop'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}

import { formatINR, type PosShift } from '../../core/models';

export interface ShiftForm {
  openingCash: string;
  actualCash: string;
  notes: string;
}

interface Props {
  mode: 'open' | 'close';
  shift: PosShift | null;
  /** Kept by the page, so what was typed is still there when the window is closed and opened again. */
  form: ShiftForm;
  onChange: (patch: Partial<ShiftForm>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function ShiftModal({ mode, shift, form, onChange, onSubmit, onClose }: Props) {
  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true">
      <form className="modal" onSubmit={onSubmit}>
        <div className="card-head">
          <h2>{mode === 'open' ? 'Open POS Shift' : `Close Shift #${shift?.id}`}</h2>
          <button type="button" className="icon-btn" onClick={onClose}><i className="fas fa-xmark" /></button>
        </div>
        <div className="card-body stack">
          {mode === 'open' ? (
            <div className="field">
              <label>Opening Drawer Cash (INR)</label>
              <input className="input" type="number" step="0.01" min="0" required value={form.openingCash} onChange={(e) => onChange({ openingCash: e.target.value })} />
            </div>
          ) : (
            <>
              <div className="spread">
                <span className="muted">Expected Drawer Cash</span>
                <strong>{formatINR(shift?.expectedCash ?? shift?.openingCash ?? 0)}</strong>
              </div>
              <div className="field">
                <label>Actual Counted Cash (INR)</label>
                <input className="input" type="number" step="0.01" min="0" required value={form.actualCash} onChange={(e) => onChange({ actualCash: e.target.value })} />
              </div>
            </>
          )}
          <div className="field">
            <label>Notes (optional)</label>
            <input className="input" value={form.notes} onChange={(e) => onChange({ notes: e.target.value })} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-accent">{mode === 'open' ? 'Open Shift' : 'Close Shift'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}

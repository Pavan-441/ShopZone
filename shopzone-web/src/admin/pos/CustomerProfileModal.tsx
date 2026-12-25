import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../core/api';
import { errorMessage, type PosCustomerProfile } from '../../core/models';

interface Props {
  /** The profile to change, or null to create one. */
  editing: PosCustomerProfile | null;
  onClose: () => void;
  onSaved: (saved: PosCustomerProfile) => void;
}

export function CustomerProfileModal({ editing, onClose, onSaved }: Props) {
  const toast = useToast();
  const [savingCust, setSavingCust] = useState(false);
  const [custForm, setCustForm] = useState({
    businessName: editing?.businessName ?? '',
    name: editing?.name ?? '',
    phone: editing?.phone ?? '',
    email: editing?.email ?? '',
    gstin: editing?.gstin ?? '',
    address: editing?.address ?? '',
    stateCode: editing?.stateCode ?? '36',
    isWholesale: editing?.role === 'B2B_BUYER',
  });

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setSavingCust(true);
    try {
      const payload = {
        name: custForm.name,
        businessName: custForm.businessName || undefined,
        phone: custForm.phone,
        email: custForm.email || undefined,
        gstin: custForm.gstin || undefined,
        address: custForm.address || undefined,
        stateCode: custForm.stateCode || '36',
        isWholesale: custForm.isWholesale,
      };
      const saved = editing
        ? await api.updatePosCustomer(editing.id, payload)
        : await api.createPosCustomer(payload);
      toast.success(
        `${editing ? 'Profile updated' : 'Profile created'} for ${saved.businessName || saved.name}`,
      );
      onSaved(saved);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingCust(false);
    }
  }

  return (
    <div className="backdrop no-print" role="dialog" aria-modal="true">
      <form className="modal" onSubmit={handleCreateCustomer}>
        <div className="card-head">
          <h2>{editing ? `Edit Customer #${editing.id}` : 'New Shop / Customer Profile'}</h2>
          <button type="button" className="icon-btn" onClick={onClose}><i className="fas fa-xmark" /></button>
        </div>
        <div className="card-body form-grid">
          <div className="field span-2">
            <label className="check">
              <input
                type="checkbox"
                checked={custForm.isWholesale}
                onChange={(e) => setCustForm({ ...custForm, isWholesale: e.target.checked })}
              />
              Wholesale / GST-Registered Shop (uses wholesale prices &amp; requires GSTIN)
            </label>
          </div>
          <div className="field">
            <label>Shop Name</label>
            <input className="input" placeholder="e.g. Sri Sai Kirana" value={custForm.businessName} onChange={(e) => setCustForm({ ...custForm, businessName: e.target.value })} />
          </div>
          <div className="field">
            <label>Owner / Contact Name *</label>
            <input className="input" required placeholder="e.g. Ramesh" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} />
          </div>
          <div className="field">
            <label>Mobile Number *</label>
            <input className="input" required placeholder="e.g. 9849012345" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} />
          </div>
          <div className="field">
            <label>Email (optional)</label>
            <input className="input" type="email" placeholder="Optional" value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} />
          </div>
          <div className="field">
            <label>GSTIN {custForm.isWholesale ? '*' : '(optional)'}</label>
            <input
              className="input"
              maxLength={15}
              required={custForm.isWholesale}
              placeholder={custForm.isWholesale ? 'Required 15-char GSTIN' : 'Optional for small shops'}
              value={custForm.gstin}
              onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="field">
            <label>State Code</label>
            <input className="input" maxLength={2} value={custForm.stateCode} onChange={(e) => setCustForm({ ...custForm, stateCode: e.target.value })} />
          </div>
          <div className="field span-2">
            <label>Address (optional)</label>
            <input className="input" placeholder="Shop address" value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} />
          </div>
          <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-accent" disabled={savingCust}>
              {savingCust && <span className="spinner" />} Save Profile
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import { useAddresses } from '../context/AddressContext';
import { useAuth } from '../context/AuthContext';
import { errorMessage, type AddressFields, type SavedAddress } from '../core/models';

export function AddressForm({
  value = null,
  submitLabel = 'Save address',
  cancellable = true,
  onSaved,
  onCancel,
}: {
  value?: SavedAddress | null;
  submitLabel?: string;
  cancellable?: boolean;
  onSaved: (saved: SavedAddress) => void;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const addressBook = useAddresses();

  const [form, setForm] = useState<AddressFields & { makeDefault: boolean }>({
    fullName: value?.fullName ?? user?.name ?? '',
    phone: value?.phone ?? '',
    street: value?.street ?? '',
    city: value?.city ?? '',
    state: value?.state ?? '',
    pinCode: value?.pinCode ?? '',
    makeDefault: value ? value.defaultAddress : addressBook.addresses.length === 0,
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = {
    fullName: form.fullName.trim().length < 2 ? 'Enter the recipient’s name.' : '',
    phone: !/^[6-9]\d{9}$/.test(form.phone.trim()) ? 'Enter a valid 10-digit mobile number.' : '',
    street: form.street.trim().length < 5 ? 'Enter your full address.' : '',
    city: form.city.trim().length < 1 ? 'City is required.' : '',
    state: form.state.trim().length < 1 ? 'State is required.' : '',
    pinCode: !/^\d{6}$/.test(form.pinCode.trim()) ? 'Enter a 6-digit PIN code.' : '',
  };

  const isValid = Object.values(errors).every((e) => !e);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid) {
      setTouched({ fullName: true, phone: true, street: true, city: true, state: true, pinCode: true });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = value
        ? await addressBook.update(value.id, form)
        : await addressBook.add(form);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, 'This address could not be saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      {error && (
        <div className="alert error span-2" role="alert">
          <i className="fas fa-circle-exclamation" /> {error}
        </div>
      )}
      <div className="field">
        <label>Full name</label>
        <input
          className={`input ${touched.fullName && errors.fullName ? 'invalid' : ''}`}
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
        />
        {touched.fullName && errors.fullName && <span className="field-error">{errors.fullName}</span>}
      </div>
      <div className="field">
        <label>Mobile number</label>
        <input
          className={`input ${touched.phone && errors.phone ? 'invalid' : ''}`}
          inputMode="numeric"
          maxLength={10}
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
        />
        {touched.phone && errors.phone && <span className="field-error">{errors.phone}</span>}
      </div>
      <div className="field span-2">
        <label>Address (house no., building, street, area)</label>
        <textarea
          className={`textarea ${touched.street && errors.street ? 'invalid' : ''}`}
          rows={2}
          value={form.street}
          onChange={(e) => setForm({ ...form, street: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, street: true }))}
        />
        {touched.street && errors.street && <span className="field-error">{errors.street}</span>}
      </div>
      <div className="field">
        <label>City / Town</label>
        <input
          className={`input ${touched.city && errors.city ? 'invalid' : ''}`}
          value={form.city}
          onChange={(e) => setForm({ ...form, city: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, city: true }))}
        />
        {touched.city && errors.city && <span className="field-error">{errors.city}</span>}
      </div>
      <div className="field">
        <label>State</label>
        <input
          className={`input ${touched.state && errors.state ? 'invalid' : ''}`}
          value={form.state}
          onChange={(e) => setForm({ ...form, state: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, state: true }))}
        />
        {touched.state && errors.state && <span className="field-error">{errors.state}</span>}
      </div>
      <div className="field">
        <label>PIN code</label>
        <input
          className={`input ${touched.pinCode && errors.pinCode ? 'invalid' : ''}`}
          inputMode="numeric"
          maxLength={6}
          value={form.pinCode}
          onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
          onBlur={() => setTouched((t) => ({ ...t, pinCode: true }))}
        />
        {touched.pinCode && errors.pinCode && <span className="field-error">{errors.pinCode}</span>}
      </div>
      {!value?.defaultAddress && (
        <label className="check span-2">
          <input
            type="checkbox"
            checked={form.makeDefault}
            onChange={(e) => setForm({ ...form, makeDefault: e.target.checked })}
          />
          Make this my default address
        </label>
      )}
      <div className="span-2 row">
        <button type="submit" className="btn btn-accent" disabled={busy}>
          {busy && <span className="spinner" />} {submitLabel}
        </button>
        {cancellable && onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

import { useEffect, useState } from 'react';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  type CustomRole,
  type StaffMember,
  type StaffRole,
} from '../core/models';
import { RoleEditor } from './RoleEditor';
import { RolesSection } from './RolesSection';

const ROLE_LABELS: Record<StaffRole, string> = {
  CASHIER: 'Cashier (Billing Counter)',
  WAREHOUSE: 'Warehouse / Stock Helper',
  MANAGER: 'Shop Manager',
  ADMIN: 'Owner / Admin',
};

export function AdminStaffPage() {
  const { admin } = useAuth();
  const toast = useToast();
  const isOwner = admin?.role === 'ADMIN';

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  // The role window: a role to change, 'new' for an empty one, or closed.
  const [roleEditor, setRoleEditor] = useState<CustomRole | 'new' | null>(null);
  const [passcodeModalMember, setPasscodeModalMember] = useState<StaffMember | null>(null);
  const [newPasscode, setNewPasscode] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    passcode: '',
    email: '',
    password: '',
    phone: '',
    role: 'CASHIER' as StaffRole,
    customRoleId: '',
  });
  async function load() {
    try {
      const [list, customRoles] = await Promise.all([api.getStaff(), api.getRoles()]);
      setStaff(list);
      setRoles(customRoles);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.passcode.trim() && (!form.email.trim() || !form.password)) {
      toast.error('Enter a 4–8 digit Passcode, or Email & Password');
      return;
    }
    setSaving(true);
    try {
      await api.createStaff({
        name: form.name.trim(),
        passcode: form.passcode.trim() || undefined,
        email: form.email.trim() || undefined,
        password: form.password || undefined,
        phone: form.phone.trim() || undefined,
        role: form.role,
        customRoleId: form.customRoleId ? Number(form.customRoleId) : null,
      });
      toast.success(`Login created for ${form.name.trim()}`);
      setModalOpen(false);
      setForm({ name: '', passcode: '', email: '', password: '', phone: '', role: 'CASHIER', customRoleId: '' });
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPasscode(e: React.FormEvent) {
    e.preventDefault();
    if (!passcodeModalMember) return;
    setSaving(true);
    try {
      await api.updateStaffStatus(passcodeModalMember.id, { passcode: newPasscode.trim() });
      toast.success(`Passcode updated for ${passcodeModalMember.name}`);
      setPasscodeModalMember(null);
      setNewPasscode('');
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(member: StaffMember) {
    try {
      const updated = await api.updateStaffStatus(member.id, { active: !member.active });
      toast.success(`${updated.name} is now ${updated.active ? 'Active' : 'Disabled'}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function changeRole(member: StaffMember, role: StaffRole) {
    try {
      await api.updateStaffStatus(member.id, { role });
      toast.success(`Updated role for ${member.name} to ${role}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function changeCustomRole(member: StaffMember, customRoleIdStr: string) {
    try {
      const customRoleId = customRoleIdStr ? Number(customRoleIdStr) : null;
      await api.updateStaffStatus(member.id, { customRoleId });
      toast.success(`Updated custom role for ${member.name}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Staff &amp; Location Roles ({staff.length})</h1>
          <p className="subtle">Create custom roles for your store, assign employees to roles, and set 4–8 digit login PINs. Every person needs their own PIN; there is no default.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {isOwner && (
            <button type="button" className="btn btn-outline" onClick={() => setRoleEditor('new')}>
              <i className="fas fa-shield-halved" /> + Create Role
            </button>
          )}
          <button type="button" className="btn btn-accent" onClick={() => setModalOpen(true)}>
            <i className="fas fa-user-plus" /> + Add Employee Login
          </button>
        </div>
      </div>

      <section className="card table-wrap">
        {loading ? (
          <div className="card-body subtle">Loading staff accounts...</div>
        ) : staff.length === 0 ? (
          <div className="card-body empty"><p>No staff accounts found.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Login (Passcode / Email)</th>
                <th>Phone</th>
                <th>Role</th>
                <th>Custom Role (Location)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((m) => {
                const canModify = isOwner || m.role !== 'ADMIN';
                return (
                  <tr key={m.id} style={{ opacity: m.active ? 1 : 0.6 }}>
                    <td><strong>{m.name}</strong></td>
                    <td>
                      <div className="row wrap" style={{ gap: 6 }}>
                        {m.hasPasscode && <span className="badge success">PIN Set</span>}
                        <span className="subtle">{m.email || 'Passcode only'}</span>
                      </div>
                    </td>
                    <td className="subtle">{m.phone || '—'}</td>
                    <td>
                      {canModify && m.email !== admin?.email ? (
                        <select
                          className="input"
                          style={{ minHeight: 32, padding: '4px 8px', width: 200 }}
                          value={m.role}
                          onChange={(e) => changeRole(m, e.target.value as StaffRole)}
                        >
                          <option value="CASHIER">{ROLE_LABELS.CASHIER}</option>
                          <option value="WAREHOUSE">{ROLE_LABELS.WAREHOUSE}</option>
                          <option value="MANAGER">{ROLE_LABELS.MANAGER}</option>
                          {isOwner && <option value="ADMIN">{ROLE_LABELS.ADMIN}</option>}
                        </select>
                      ) : (
                        <span className="badge info">{ROLE_LABELS[m.role] || m.role}</span>
                      )}
                    </td>
                    <td>
                      {isOwner && m.role !== 'ADMIN' ? (
                        <select
                          className="input"
                          style={{ minHeight: 32, padding: '4px 8px', width: 170 }}
                          value={m.customRoleId ? String(m.customRoleId) : ''}
                          onChange={(e) => changeCustomRole(m, e.target.value)}
                        >
                          <option value="">Default ({m.role})</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id} disabled={!r.active}>{r.name}{r.active ? '' : ' (off)'}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="subtle">{m.customRole?.name || 'Default'}</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${m.active ? 'success' : 'danger'}`}>
                        {m.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td>
                      {canModify && m.email !== admin?.email ? (
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setPasscodeModalMember(m);
                              setNewPasscode('');
                            }}
                          >
                            {m.hasPasscode ? 'Reset PIN' : 'Set PIN'}
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${m.active ? 'btn-danger' : 'btn-outline'}`}
                            onClick={() => toggleActive(m)}
                          >
                            {m.active ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      ) : m.email === admin?.email && isOwner ? (
                        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setPasscodeModalMember(m);
                              setNewPasscode('');
                            }}
                          >
                            {m.hasPasscode ? 'Reset PIN' : 'Set PIN'}
                          </button>
                          <span className="subtle">You</span>
                        </div>
                      ) : (
                        <span className="subtle">{m.email === admin?.email ? 'You' : 'Owner only'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <RolesSection
        roles={roles}
        isOwner={isOwner}
        onCreate={() => setRoleEditor('new')}
        onEdit={setRoleEditor}
        onChanged={load}
      />

      {roleEditor && (
        <RoleEditor role={roleEditor === 'new' ? null : roleEditor} onClose={() => setRoleEditor(null)} onSaved={load} />
      )}

      {modalOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={handleCreate}>
            <div className="card-head">
              <h2>Add New Staff Login</h2>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body form-grid">
              <div className="field">
                <label>Staff Name *</label>
                <input
                  className="input"
                  required
                  minLength={2}
                  placeholder="e.g. Raju"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Mobile Number (optional)</label>
                <input
                  className="input"
                  placeholder="e.g. 9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Employee Passcode (4–8 digits)</label>
                <PasswordInput
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  placeholder="e.g. 1234 (for fast POS login)"
                  value={form.passcode}
                  onChange={(e) => setForm({ ...form, passcode: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                />
              </div>
              <div className="field">
                <label>Login Email (optional if PIN set)</label>
                <input
                  className="input"
                  type="email"
                  placeholder="e.g. raju@shopzone.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Password (optional if PIN set)</label>
                <PasswordInput
                  minLength={6}
                  placeholder="Min 6 chars (optional)"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Base Access *</label>
                <select
                  className="input"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}
                >
                  <option value="CASHIER">{ROLE_LABELS.CASHIER}</option>
                  <option value="WAREHOUSE">{ROLE_LABELS.WAREHOUSE}</option>
                  <option value="MANAGER">{ROLE_LABELS.MANAGER}</option>
                  {isOwner && <option value="ADMIN">{ROLE_LABELS.ADMIN}</option>}
                </select>
              </div>
              {isOwner && roles.length > 0 && form.role !== 'ADMIN' && (
                <div className="field span-2">
                  <label>Assign Custom Role (optional)</label>
                  <select
                    className="input"
                    value={form.customRoleId}
                    onChange={(e) => setForm({ ...form, customRoleId: e.target.value })}
                  >
                    <option value="">Use Default {form.role} Permissions</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id} disabled={!r.active}>{r.name}{r.active ? '' : ' (off)'}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} Create Login
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {passcodeModalMember && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={handleResetPasscode} style={{ maxWidth: 400 }}>
            <div className="card-head">
              <h2>{passcodeModalMember.hasPasscode ? 'Reset' : 'Set'} Passcode — {passcodeModalMember.name}</h2>
              <button type="button" className="icon-btn" onClick={() => setPasscodeModalMember(null)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body stack">
              <div className="field">
                <label>New Passcode (4–8 digits) *</label>
                <PasswordInput
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  required
                  placeholder="Enter 4–8 digit PIN"
                  style={{ fontSize: '1.25rem', letterSpacing: '0.3em', textAlign: 'center' }}
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setPasscodeModalMember(null)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving || newPasscode.length < 4}>
                  {saving && <span className="spinner" />} Save Passcode
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

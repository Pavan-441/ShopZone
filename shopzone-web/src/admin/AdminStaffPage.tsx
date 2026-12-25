import { useEffect, useState } from 'react';
import { PasswordInput } from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  type CustomRole,
  type StaffMember,
  type StaffModuleFlags,
  type StaffRole,
} from '../core/models';

const MODULE_LIST: Array<{ key: keyof StaffModuleFlags; label: string }> = [
  { key: 'pos', label: 'POS Billing' },
  { key: 'products', label: 'Products' },
  { key: 'inventory', label: 'Stock & Batches' },
  { key: 'onlineStore', label: 'Online Orders' },
  { key: 'b2bMode', label: 'B2B Mode' },
  { key: 'khata', label: 'Credit Account' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'returns', label: 'Returns' },
  { key: 'promos', label: 'Promos' },
  { key: 'analytics', label: 'Reports & P&L' },
];

const EMPTY_PERMS: Record<string, boolean> = {
  pos: true,
  products: false,
  inventory: false,
  onlineStore: false,
  b2bMode: true,
  khata: true,
  purchases: false,
  returns: false,
  promos: false,
  analytics: false,
};

const ROLE_LABELS: Record<StaffRole, string> = {
  CASHIER: 'Cashier (Billing Counter)',
  WAREHOUSE: 'Warehouse / Stock Helper',
  MANAGER: 'Shop Manager',
  ADMIN: 'Owner / Admin',
};

export function AdminStaffPage() {
  const { admin } = useAuth();
  const { flags } = useSettings();
  const toast = useToast();
  const isOwner = admin?.role === 'ADMIN';

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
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
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissions: { ...EMPTY_PERMS },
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

  function openNewRoleModal() {
    setEditingRole(null);
    setRoleForm({ name: '', description: '', permissions: { ...EMPTY_PERMS } });
    setRoleModalOpen(true);
  }

  function openEditRoleModal(r: CustomRole) {
    setEditingRole(r);
    setRoleForm({
      name: r.name,
      description: r.description ?? '',
      permissions: { ...EMPTY_PERMS, ...(r.permissions as Record<string, boolean>) },
    });
    setRoleModalOpen(true);
  }

  async function handleSaveRole(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingRole) {
        await api.updateRole(editingRole.id, roleForm);
        toast.success(`Role "${roleForm.name.trim()}" updated`);
      } else {
        await api.createRole(roleForm);
        toast.success(`Role "${roleForm.name.trim()}" created`);
      }
      setRoleModalOpen(false);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRole(r: CustomRole) {
    try {
      await api.deleteRole(r.id);
      toast.info(`Role "${r.name}" deleted`);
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
            <button type="button" className="btn btn-outline" onClick={openNewRoleModal}>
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
                            <option key={r.id} value={r.id}>{r.name}</option>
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

      {/* Location Custom Roles Section */}
      <section className="card">
        <div className="card-head wrap">
          <div>
            <h3>Location Roles &amp; Module Permissions ({roles.length})</h3>
            <span className="subtle">Custom roles created for this store. Assigned employees get only the modules ticked below.</span>
          </div>
          {isOwner && (
            <button type="button" className="btn btn-outline btn-sm" onClick={openNewRoleModal}>
              + Create Role
            </button>
          )}
        </div>
        <div className="card-body table-wrap">
          {roles.length === 0 ? (
            <p className="subtle">No custom roles yet. Click &ldquo;+ Create Role&rdquo; to define a role like Senior Cashier or Stock Clerk.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Role Name</th>
                  <th>Allowed Modules</th>
                  <th>Employees</th>
                  {isOwner && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => {
                  const granted = MODULE_LIST.filter((m) => r.permissions?.[m.key] === true).map((m) => m.label);
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="strong">{r.name}</div>
                        {r.description && <div className="subtle">{r.description}</div>}
                      </td>
                      <td>
                        <div className="row wrap" style={{ gap: 4 }}>
                          {granted.length === 0 ? (
                            <span className="subtle">No modules granted</span>
                          ) : (
                            granted.map((g) => <span key={g} className="badge success">{g}</span>)
                          )}
                        </div>
                      </td>
                      <td>{r.userCount ?? 0}</td>
                      {isOwner && (
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditRoleModal(r)}>Edit</button>
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteRole(r)}>Delete</button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {roleModalOpen && (
        <div className="backdrop" role="dialog" aria-modal="true">
          <form className="modal" onSubmit={handleSaveRole} style={{ maxWidth: 560 }}>
            <div className="card-head">
              <h2>{editingRole ? `Edit Role: ${editingRole.name}` : 'Create Location Role'}</h2>
              <button type="button" className="icon-btn" onClick={() => setRoleModalOpen(false)}>
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="card-body form-grid">
              <div className="field span-2">
                <label>Role Name *</label>
                <input
                  className="input"
                  required
                  minLength={2}
                  placeholder="e.g. Senior Cashier"
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                />
              </div>
              <div className="field span-2">
                <label>Description (optional)</label>
                <input
                  className="input"
                  placeholder="e.g. Can handle POS billing, Credit Account, and Returns"
                  value={roleForm.description}
                  onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                />
              </div>
              <div className="span-2">
                <label className="strong" style={{ display: 'block', marginBottom: 8 }}>Module Permissions</label>
                <div className="form-grid">
                  {MODULE_LIST.map((mod) => {
                    const storeAllowed =
                      mod.key === 'products' || mod.key === 'inventory' ? true : Boolean(flags[mod.key]);
                    return (
                      <label
                        key={mod.key}
                        className="row"
                        style={{
                          padding: 8,
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius)',
                          opacity: storeAllowed ? 1 : 0.5,
                          cursor: storeAllowed ? 'pointer' : 'not-allowed',
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={!storeAllowed}
                          checked={storeAllowed && Boolean(roleForm.permissions[mod.key])}
                          onChange={(e) =>
                            setRoleForm({
                              ...roleForm,
                              permissions: { ...roleForm.permissions, [mod.key]: e.target.checked },
                            })
                          }
                        />
                        <span className="grow">{mod.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="span-2 row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setRoleModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-accent" disabled={saving}>
                  {saving && <span className="spinner" />} {editingRole ? 'Save Role' : 'Create Role'}
                </button>
              </div>
            </div>
          </form>
        </div>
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
                      <option key={r.id} value={r.id}>{r.name}</option>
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

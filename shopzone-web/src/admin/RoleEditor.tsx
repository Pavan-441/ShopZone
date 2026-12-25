import { useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type CustomRole } from '../core/models';
import {
  ACTION_LABELS,
  PERMISSION_ACTIONS,
  operationsOf,
  rowsOf,
  withOperation,
  type PermissionModule,
} from '../core/roleOperations';
import './RoleEditor.css';
import { storeModules } from './roleModules';

interface Props {
  /** The role to change, or null for a new one. */
  role: CustomRole | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

/** A custom role: its name, the modules it opens, and what it may do in each of them. */
export function RoleEditor({ role, onClose, onSaved }: Props) {
  const toast = useToast();
  const { flags } = useSettings();
  const modules = storeModules(flags);
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  // Also holds what the role has in modules outside the store's plan: not shown, and saved back unchanged.
  const [open, setOpen] = useState(role?.permissions ?? {});
  const [granted, setGranted] = useState<ReadonlySet<string>>(new Set(role?.permissions.operations));
  const [saving, setSaving] = useState(false);

  const picked = modules.filter((m) => open[m.key]);
  const shown = picked.flatMap((m) => operationsOf(m.key));
  const count = (operations: string[]) => operations.filter((o) => granted.has(o)).length;

  function grantAll(operations: string[], on: boolean) {
    setGranted((prev) => {
      const next = new Set(prev);
      for (const operation of operations) {
        if (on) next.add(operation);
        else next.delete(operation);
      }
      return next;
    });
  }

  /** Opening a module allows everything in it; the owner then clears what this role should not do. */
  function toggleModule(module: PermissionModule, on: boolean) {
    setOpen((prev) => ({ ...prev, [module]: on }));
    grantAll(operationsOf(module), on);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (picked.length === 0) {
      toast.error('Choose at least one module for this role');
      return;
    }
    setSaving(true);
    const data = {
      name: name.trim(),
      description: description.trim(),
      permissions: { ...open, operations: [...granted] },
    };
    try {
      await (role ? api.updateRole(role.id, data) : api.createRole(data));
      toast.success(`Role "${data.name}" ${role ? 'updated' : 'created'}`);
      onClose();
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="role-editor-title">
      <form className="modal role-editor" onSubmit={save}>
        <div className="card-head">
          <h2 id="role-editor-title">{role ? `Edit role: ${role.name}` : 'Create role'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>

        <div className="card-body stack" style={{ gap: 18 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="role-name">Role name *</label>
              <input
                id="role-name"
                className="input"
                required
                minLength={2}
                maxLength={80}
                placeholder="e.g. Senior Cashier"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="role-description">Description (optional)</label>
              <input
                id="role-description"
                className="input"
                maxLength={200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <fieldset className="role-modules">
            <legend>Modules this role can open</legend>
            {modules.map((m) => (
              <label key={m.key} className={`role-module ${open[m.key] ? 'on' : ''}`}>
                <input type="checkbox" checked={Boolean(open[m.key])} onChange={(e) => toggleModule(m.key, e.target.checked)} />
                {m.label}
              </label>
            ))}
          </fieldset>

          {picked.length === 0 ? (
            <p className="muted">Choose a module to set what this role can do there.</p>
          ) : (
            <div>
              <div className="spread wrap" style={{ marginBottom: 8 }}>
                <strong>What this role can do</strong>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={count(shown) === shown.length}
                    onChange={(e) => grantAll(shown, e.target.checked)}
                  />
                  Select all ({count(shown)} of {shown.length})
                </label>
              </div>
              <div className="table-wrap role-grid">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Permission</th>
                      {PERMISSION_ACTIONS.map((a) => <th key={a}>{ACTION_LABELS[a]}</th>)}
                    </tr>
                  </thead>
                  {picked.map((m) => (
                    <tbody key={m.key} aria-label={m.label}>
                      <tr className="role-grid-module">
                        <th colSpan={PERMISSION_ACTIONS.length + 1} scope="rowgroup">
                          {m.label} <span>{count(operationsOf(m.key))} of {operationsOf(m.key).length}</span>
                        </th>
                      </tr>
                      {rowsOf(m.key).map((row) => (
                        <tr key={row.label}>
                          <td>
                            {row.label}
                            {row.hint && <div className="subtle">{row.hint}</div>}
                          </td>
                          {PERMISSION_ACTIONS.map((action) => {
                            const operation = row.ops[action];
                            return (
                              <td key={action}>
                                {operation ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`${row.label}: ${ACTION_LABELS[action]}`}
                                    checked={granted.has(operation)}
                                    onChange={(e) => setGranted(withOperation(granted, row, action, e.target.checked))}
                                  />
                                ) : (
                                  <span className="subtle" aria-hidden="true">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="role-editor-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-accent" disabled={saving}>
            {saving && <span className="spinner" />} {role ? 'Save role' : 'Create role'}
          </button>
        </div>
      </form>
    </div>
  );
}

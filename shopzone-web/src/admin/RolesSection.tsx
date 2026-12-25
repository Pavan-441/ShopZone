import { useState } from 'react';
import { Switch } from '../components/Switch';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type CustomRole } from '../core/models';
import { operationsOf } from '../core/roleOperations';
import { storeModules } from './roleModules';

interface Props {
  roles: CustomRole[];
  /** Only the owner creates and changes roles; a manager just sees them. */
  isOwner: boolean;
  onCreate: () => void;
  onEdit: (role: CustomRole) => void;
  onChanged: () => Promise<void>;
}

const people = (count: number) => (count === 1 ? '1 employee' : `${count} employees`);

/** The store's custom roles, with an on/off switch each. */
export function RolesSection({ roles, isOwner, onCreate, onEdit, onChanged }: Props) {
  const toast = useToast();
  const { flags } = useSettings();
  const modules = storeModules(flags);
  const [busy, setBusy] = useState<number | null>(null);

  async function run(role: CustomRole, action: () => Promise<unknown>, done: string) {
    setBusy(role.id);
    try {
      await action();
      toast.success(done);
      await onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  function toggle(role: CustomRole, active: boolean) {
    const warning = `Switch off "${role.name}"? ${people(role.userCount)} will not be able to open anything until it is on again.`;
    if (!active && role.userCount > 0 && !window.confirm(warning)) return;
    void run(role, () => api.setRoleActive(role.id, active), `Role "${role.name}" is ${active ? 'on' : 'off'}`);
  }

  function remove(role: CustomRole) {
    if (!window.confirm(`Delete the role "${role.name}"? This cannot be undone.`)) return;
    void run(role, () => api.deleteRole(role.id), `Role "${role.name}" deleted`);
  }

  return (
    <section className="card">
      <div className="card-head wrap">
        <div>
          <h3>Location Roles ({roles.length})</h3>
          <span className="subtle">What people with a custom role can open, and what they can do there.</span>
        </div>
        {isOwner && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onCreate}>+ Create Role</button>
        )}
      </div>
      <div className="card-body table-wrap">
        {roles.length === 0 ? (
          <p className="subtle">No custom roles yet. Create one for people such as a Senior Cashier or a Stock Clerk.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Modules</th>
                <th>Permissions</th>
                <th>Employees</th>
                <th>On</th>
                {isOwner && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => {
                const opened = modules.filter((m) => r.permissions[m.key]);
                const possible = opened.flatMap((m) => operationsOf(m.key));
                const allowed = possible.filter((o) => r.permissions.operations?.includes(o));
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="strong">{r.name}</div>
                      {r.description && <div className="subtle">{r.description}</div>}
                    </td>
                    <td>
                      <div className="row wrap" style={{ gap: 4 }}>
                        {opened.length === 0 && <span className="subtle">None</span>}
                        {opened.map((m) => (
                          <span key={m.key} className={`badge ${r.active ? 'success' : ''}`}>{m.label}</span>
                        ))}
                      </div>
                    </td>
                    <td>{allowed.length} of {possible.length}</td>
                    <td>{r.userCount}</td>
                    <td>
                      <Switch
                        on={r.active}
                        label={`Role ${r.name}`}
                        title={r.active ? 'On. Switch off to block the people who have it.' : 'Off. Its people can open nothing.'}
                        disabled={!isOwner || busy === r.id}
                        onChange={(on) => toggle(r, on)}
                      />
                    </td>
                    {isOwner && (
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => onEdit(r)}>Edit</button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={r.userCount > 0 || busy === r.id}
                            title={r.userCount > 0 ? `Given to ${people(r.userCount)}. Give them another role first.` : undefined}
                            onClick={() => remove(r)}
                          >
                            Delete
                          </button>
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
  );
}

import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type AuditLogEntry } from '../core/models';

export function SuperAdminAuditPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getAuditLogs()
      .then(setLogs)
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  const filtered = logs.filter((l) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.entityType.toLowerCase().includes(q) ||
      (l.entityId ?? '').toLowerCase().includes(q) ||
      (l.actorRole ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Platform Activity Log ({filtered.length})</h1>
          <p className="subtle">Recent root-platform and tenant administration events.</p>
        </div>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Filter by action, entity, or actor..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <section className="card table-wrap">
        {loading ? (
          <div className="card-body subtle">Loading activity log...</div>
        ) : filtered.length === 0 ? (
          <div className="card-body empty"><p>No matching audit entries.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor Role</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Entity ID</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="subtle">{new Date(l.createdAt).toLocaleString()}</td>
                  <td>{l.actorRole || 'System'}</td>
                  <td><span className="badge info">{l.action}</span></td>
                  <td>{l.entityType}</td>
                  <td className="subtle">{l.entityId || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

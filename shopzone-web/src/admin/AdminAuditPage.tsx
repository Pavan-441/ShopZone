import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type AuditLogEntry } from '../core/models';

export function AdminAuditPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await api.getAuditLogs();
      setLogs(data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = logs.filter((row) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      row.action.toLowerCase().includes(q) ||
      row.entityType.toLowerCase().includes(q) ||
      (row.entityId ?? '').toLowerCase().includes(q) ||
      (row.actorRole ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="spread wrap">
        <div>
          <h1>Audit Logs</h1>
          <p className="subtle">Latest 200 critical mutations across products, stock, orders, POS, and khata</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()} disabled={loading}>
          <i className="fas fa-rotate" /> Refresh
        </button>
      </div>

      <div className="card">
        <div className="card-head">
          <input
            className="input"
            placeholder="Filter by action, entity type, entity ID, or role..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ maxWidth: 380 }}
          />
          <span className="subtle">{filtered.length} entries</span>
        </div>

        {loading ? (
          <div className="card-body"><div className="skeleton" style={{ height: 180 }} /></div>
        ) : filtered.length === 0 ? (
          <div className="card-body empty">No audit log entries found.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Before</th>
                  <th>After</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td>
                      {row.actorId ? `#${row.actorId}` : 'System'}
                      {row.actorRole && <div className="subtle">{row.actorRole}</div>}
                    </td>
                    <td><span className="badge info">{row.action}</span></td>
                    <td>
                      <div className="strong">{row.entityType}</div>
                      {row.entityId && <div className="subtle">ID: {row.entityId}</div>}
                    </td>
                    <td style={{ maxWidth: 260, fontSize: '0.78rem', wordBreak: 'break-word' }}>
                      <code>{row.beforeJson || '—'}</code>
                    </td>
                    <td style={{ maxWidth: 260, fontSize: '0.78rem', wordBreak: 'break-word' }}>
                      <code>{row.afterJson || '—'}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

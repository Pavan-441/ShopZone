import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type ContactMessage } from '../core/models';

export function SuperAdminMessagesPage() {
  const toast = useToast();
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getContactMessages()
      .then(setMessages)
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Platform Inquiries ({messages.length})</h1>
          <p className="subtle">Support requests and contact messages received on the root platform.</p>
        </div>
      </div>

      <section className="card table-wrap">
        {loading ? (
          <div className="card-body subtle">Loading messages...</div>
        ) : messages.length === 0 ? (
          <div className="card-body empty"><p>No inquiries yet.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>From</th>
                <th>Email</th>
                <th>Subject</th>
                <th>Message</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong></td>
                  <td className="subtle">{m.email}</td>
                  <td>{m.subject}</td>
                  <td>{m.message}</td>
                  <td className="subtle">{m.createdAt ? new Date(m.createdAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

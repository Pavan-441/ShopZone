import { useEffect, useState } from 'react';
import { api } from '../core/api';
import type { ContactMessage, UserRecord } from '../core/models';

export function AdminCustomersPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);

  useEffect(() => {
    api.getUsers().then(setUsers).catch(() => {});
  }, []);

  return (
    <div className="stack">
      <h1>Customers & Users ({users.length})</h1>
      <section className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>#{u.id}</td>
                <td><strong>{u.name}</strong></td>
                <td>{u.email}</td>
                <td><span className="badge info">{u.role || 'CUSTOMER'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function AdminMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);

  useEffect(() => {
    api.getContactMessages().then(setMessages).catch(() => {});
  }, []);

  return (
    <div className="stack">
      <h1>Customer Messages ({messages.length})</h1>
      {messages.length === 0 ? (
        <div className="card empty"><p>No customer messages yet.</p></div>
      ) : (
        messages.map((m) => (
          <div key={m.id} className="card card-body stack" style={{ gap: 6 }}>
            <div className="spread wrap">
              <strong>{m.subject}</strong>
              <span className="subtle">{m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}</span>
            </div>
            <div className="subtle">{m.name} ({m.email})</div>
            <p>{m.message}</p>
          </div>
        ))
      )}
    </div>
  );
}

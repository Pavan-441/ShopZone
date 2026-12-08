import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../core/api';
import {
  formatINR,
  ORDER_STATUSES,
  STATUS_LABEL,
  statusTone,
  type ContactMessage,
  type Order,
  type Product,
  type UserRecord,
} from '../core/models';

export function AdminDashboardPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getAllOrders(), api.getUsers(), api.getProducts(), api.getContactMessages()])
      .then(([o, u, p, m]) => {
        setOrders(o);
        setUsers(u);
        setProducts(p);
        setMessages(m);
      })
      .finally(() => setLoading(false));
  }, []);

  const revenue = orders.filter((o) => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0);
  const needsAction = orders.filter((o) => o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING').length;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Admin Dashboard</h1>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Revenue (excl. cancelled)</span>
          <strong style={{ fontSize: '1.4rem' }}>{formatINR(revenue)}</strong>
        </Link>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Total orders</span>
          <strong style={{ fontSize: '1.4rem' }}>{orders.length}</strong>
        </Link>
        <Link to="/admin/orders" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Awaiting action</span>
          <strong style={{ fontSize: '1.4rem' }}>{needsAction}</strong>
        </Link>
        <Link to="/admin/customers" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Users</span>
          <strong style={{ fontSize: '1.4rem' }}>{users.length}</strong>
        </Link>
        <Link to="/admin/products" className="card card-pad stack" style={{ color: 'var(--text)' }}>
          <span className="subtle">Products</span>
          <strong style={{ fontSize: '1.4rem' }}>{products.length}</strong>
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 16 }}>
        <section className="card">
          <div className="card-head">
            <h2>Recent orders</h2>
            <Link to="/admin/orders" className="btn btn-ghost btn-sm">View all</Link>
          </div>
          {loading ? (
            <div className="card-body"><div className="skeleton" style={{ height: 140 }} /></div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id}>
                      <td><strong>#{o.id}</strong></td>
                      <td>{o.user?.name || '—'}</td>
                      <td>{formatINR(o.totalAmount)}</td>
                      <td><span className={`badge ${statusTone(o.orderStatus)}`}>{STATUS_LABEL[o.orderStatus]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head"><h2>Orders by status</h2></div>
            <div className="card-body stack">
              {ORDER_STATUSES.map((s) => {
                const count = orders.filter((o) => o.orderStatus === s).length;
                return (
                  <div key={s} className="spread">
                    <span>{STATUS_LABEL[s]}</span>
                    <span className={`badge ${statusTone(s)}`}>{count}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Latest messages</h2>
              <Link to="/admin/messages" className="btn btn-ghost btn-sm">View all</Link>
            </div>
            <div className="card-body stack">
              {messages.slice(0, 3).map((m) => (
                <div key={m.id}>
                  <div className="strong">{m.subject}</div>
                  <div className="subtle">{m.name}</div>
                </div>
              ))}
              {messages.length === 0 && <p className="muted">No messages yet.</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

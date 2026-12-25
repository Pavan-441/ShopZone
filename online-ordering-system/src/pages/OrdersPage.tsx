import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../core/api';
import { formatINR, itemCount, orderItemName, paymentMethodLabel, STATUS_LABEL, statusTone, type Order } from '../core/models';
import { useStorePath } from '../core/storefront';

export function OrdersPage() {
  const { user } = useAuth();
  const pLink = useStorePath();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    api
      .getUserOrders(user.id)
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [user]);

  if (loading) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 220 }} />
      </div>
    );
  }

  return (
    <div className="container page stack">
      <div className="page-head">
        <div>
          <h1>My Orders</h1>
          <p>{orders.length} order{orders.length === 1 ? '' : 's'} placed</p>
        </div>
        <Link to={pLink('/products')} className="btn btn-outline">Shop more</Link>
      </div>

      {orders.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon"><i className="fas fa-box-open" /></div>
          <h2>No orders yet</h2>
          <p>When you place an order, it will appear here with live tracking.</p>
          <Link to={pLink('/products')} className="btn btn-accent">Start shopping</Link>
        </div>
      ) : (
        <div className="stack">
          {orders.map((o) => {
            const items = o.orderItems ?? [];
            const title = items[0] ? orderItemName(items[0]) : `Order #${o.id}`;
            return (
              <Link key={o.id} to={pLink(`/orders/${o.id}`)} className="card card-pad" style={{ color: 'var(--text)', textDecoration: 'none' }}>
                <div className="spread wrap">
                  <div>
                    <div className="strong">Order #{o.id} · {title}{items.length > 1 ? ` + ${items.length - 1} more` : ''}</div>
                    <div className="subtle">
                      {new Date(o.orderDate).toLocaleString()} · {itemCount(items)} item(s) · {paymentMethodLabel(o.paymentMethod)}
                    </div>
                  </div>
                  <div className="row">
                    <span className={`badge ${statusTone(o.orderStatus)}`}>
                      <span className="dot" /> {STATUS_LABEL[o.orderStatus] || o.orderStatus}
                    </span>
                    <strong style={{ minWidth: 80, textAlign: 'right' }}>{formatINR(o.totalAmount)}</strong>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

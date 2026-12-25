import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../core/api';
import { errorMessage, formatINR, PAYMENT_LABEL, STATUS_LABEL, statusTone, type InvoiceVerification } from '../core/models';
import { useStorePath } from '../core/storefront';

export function InvoiceVerifyPage() {
  const pLink = useStorePath();
  const { hash } = useParams();
  const [data, setData] = useState<InvoiceVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hash) {
      setError('Invalid verification link');
      setLoading(false);
      return;
    }
    api
      .verifyInvoice(hash)
      .then(setData)
      .catch((e) => setError(errorMessage(e, 'Invoice could not be verified')))
      .finally(() => setLoading(false));
  }, [hash]);

  if (loading) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 240 }} />
      </div>
    );
  }

  if (error || !data || !data.verified) {
    return (
      <div className="container page">
        <div className="card empty">
          <i className="fas fa-circle-xmark" style={{ fontSize: '2.5rem', color: 'var(--danger)' }} />
          <h2>Verification Failed</h2>
          <p className="muted">{error || 'This invoice hash is not valid or does not exist.'}</p>
          <Link to={pLink('/')} className="btn btn-primary">Go to Storefront</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page" style={{ maxWidth: 640 }}>
      <div className="card">
        <div className="card-head">
          <div className="row">
            <i className="fas fa-shield-check" style={{ color: 'var(--success)', fontSize: '1.4rem' }} />
            <div>
              <h2>Verified Tax Invoice</h2>
              <span className="subtle">{data.storeName}{data.storeGstin ? ` · GSTIN ${data.storeGstin}` : ''}</span>
            </div>
          </div>
          <span className="badge success">Authentic</span>
        </div>
        <div className="card-body price-rows">
          <div className="spread"><span className="muted">Invoice / Order No.</span><strong>{data.orderNumber}</strong></div>
          <div className="spread"><span className="muted">Date</span><span>{new Date(data.orderDate).toLocaleString()}</span></div>
          <div className="spread"><span className="muted">Items</span><span>{data.itemCount}</span></div>
          <div className="spread">
            <span className="muted">Order Status</span>
            <span className={`badge ${statusTone(data.orderStatus)}`}>{STATUS_LABEL[data.orderStatus] || data.orderStatus}</span>
          </div>
          <div className="spread">
            <span className="muted">Payment Status</span>
            <span className={`badge ${statusTone(data.paymentStatus)}`}>{PAYMENT_LABEL[data.paymentStatus] || data.paymentStatus}</span>
          </div>
          {data.subtotalAmount != null && (
            <div className="spread"><span className="muted">Subtotal</span><span>{formatINR(data.subtotalAmount)}</span></div>
          )}
          {data.discountAmount != null && data.discountAmount > 0 && (
            <div className="spread" style={{ color: 'var(--success)' }}><span>Discount</span><span>−{formatINR(data.discountAmount)}</span></div>
          )}
          {data.cgstAmount != null && data.cgstAmount > 0 && (
            <div className="spread"><span className="muted">CGST</span><span>{formatINR(data.cgstAmount)}</span></div>
          )}
          {data.sgstAmount != null && data.sgstAmount > 0 && (
            <div className="spread"><span className="muted">SGST</span><span>{formatINR(data.sgstAmount)}</span></div>
          )}
          {data.igstAmount != null && data.igstAmount > 0 && (
            <div className="spread"><span className="muted">IGST</span><span>{formatINR(data.igstAmount)}</span></div>
          )}
          {data.roundOff != null && data.roundOff !== 0 && (
            <div className="spread"><span className="muted">Round off</span><span>{data.roundOff > 0 ? `+${data.roundOff}` : data.roundOff}</span></div>
          )}
          <div className="spread price-total"><span>Total Amount</span><span>{formatINR(data.totalAmount)}</span></div>
        </div>
      </div>
    </div>
  );
}

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Order, StoreSettings } from '../core/models';
import { formatINR, orderItemName, orderItemPrice, splitAddress } from '../core/models';

/**
 * The A4 tax invoice of an online order, laid out with the details GST invoice rules ask for: seller name, address and
 * GSTIN, invoice number and date, place of supply, the buyer (and their GSTIN for B2B), HSN, taxable value and the
 * CGST/SGST or IGST of every line. POS sales have their own 80 mm counter receipt; this is for online orders only.
 *
 * Rendered outside the app (a portal) and only while printing; `onDone` runs after the print dialog closes.
 */
export function OnlineTaxInvoice({
  order,
  store,
  onDone,
}: {
  order: Order;
  store: StoreSettings | null;
  onDone: () => void;
}) {
  useEffect(() => {
    document.body.classList.add('printing-invoice');
    const done = () => {
      document.body.classList.remove('printing-invoice');
      onDone();
    };
    window.addEventListener('afterprint', done, { once: true });
    const timer = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-invoice');
    };
  }, [onDone]);

  const items = order.orderItems ?? [];
  const interState = (order.igstAmount ?? 0) > 0;
  const addr = splitAddress(order.shippingAddress);
  const supplyState = order.placeOfSupplyStateCode || store?.stateCode || '';
  const taxable = items.reduce((s, i) => s + (i.taxableAmount ?? 0), 0);
  const split = (tax: number) => {
    const cgst = Math.round((tax / 2) * 100) / 100;
    return { cgst, sgst: Math.round((tax - cgst) * 100) / 100 };
  };

  return createPortal(
    <div className="online-invoice">
      <header className="oi-head">
        <div>
          <div className="oi-seller">{store?.legalName || store?.storeName}</div>
          {store?.legalName && store.storeName !== store.legalName && <div>Trade name: {store.storeName}</div>}
          {store?.address && <div>{store.address}</div>}
          {(store?.phone || store?.email) && <div>{[store?.phone, store?.email].filter(Boolean).join(' | ')}</div>}
          {store?.gstin && <div>GSTIN: <strong>{store.gstin}</strong></div>}
          {store?.stateCode && <div>State code: {store.stateCode}</div>}
        </div>
        <div className="oi-title">
          <div className="oi-doc">{store?.gstin ? 'TAX INVOICE' : 'INVOICE'}</div>
          <div>Online sale</div>
          <div>Original for recipient</div>
        </div>
      </header>

      <section className="oi-meta">
        <div>
          <div><span>Invoice no.</span> <strong>{order.orderNumber || `Order #${order.id}`}</strong></div>
          <div><span>Invoice date</span> {new Date(order.orderDate).toLocaleDateString('en-IN')}</div>
          <div><span>Order</span> #{order.id}</div>
          <div><span>Place of supply</span> State code {supplyState}</div>
          <div><span>Reverse charge</span> No</div>
        </div>
        <div>
          <div className="oi-label">Bill to / Ship to</div>
          <div><strong>{addr.recipient || order.user?.name || 'Customer'}</strong></div>
          <div>{addr.text}</div>
          <div>Phone: {order.contactPhone}</div>
          {order.buyerGstin && <div>GSTIN: {order.buyerGstin}</div>}
        </div>
      </section>

      <table className="oi-items">
        <thead>
          <tr>
            <th>#</th>
            <th>Item</th>
            <th>HSN</th>
            <th className="num">Qty</th>
            <th className="num">Rate</th>
            <th className="num">Discount</th>
            <th className="num">Taxable</th>
            <th className="num">GST %</th>
            {interState ? <th className="num">IGST</th> : (
              <>
                <th className="num">CGST</th>
                <th className="num">SGST</th>
              </>
            )}
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => {
            const tax = item.taxAmount ?? 0;
            const { cgst, sgst } = split(tax);
            return (
              <tr key={item.id ?? idx}>
                <td>{idx + 1}</td>
                <td>{orderItemName(item)}</td>
                <td>{item.hsnCode || '—'}</td>
                <td className="num">{item.quantity}</td>
                <td className="num">{formatINR(orderItemPrice(item))}</td>
                <td className="num">{formatINR(item.discountAmount ?? 0)}</td>
                <td className="num">{formatINR(item.taxableAmount ?? 0)}</td>
                <td className="num">{item.gstRate ?? 0}%</td>
                {interState ? <td className="num">{formatINR(tax)}</td> : (
                  <>
                    <td className="num">{formatINR(cgst)}</td>
                    <td className="num">{formatINR(sgst)}</td>
                  </>
                )}
                <td className="num">{formatINR(item.subtotal ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="oi-foot">
        <div className="oi-pay">
          <div><span>Payment</span> {order.paymentMethod} ({order.paymentStatus})</div>
          {order.paymentId && <div><span>Reference</span> {order.paymentId}</div>}
          {order.couponCode && <div><span>Coupon</span> {order.couponCode}</div>}
          {order.verificationHash && (
            <div><span>Verify</span> {window.location.origin}/verify-invoice/{order.verificationHash}</div>
          )}
        </div>
        <div className="oi-totals">
          <div><span>Taxable value</span> {formatINR(taxable)}</div>
          {interState ? (
            <div><span>IGST</span> {formatINR(order.igstAmount ?? 0)}</div>
          ) : (
            <>
              <div><span>CGST</span> {formatINR(order.cgstAmount ?? 0)}</div>
              <div><span>SGST</span> {formatINR(order.sgstAmount ?? 0)}</div>
            </>
          )}
          {(order.roundOff ?? 0) !== 0 && <div><span>Round off</span> {formatINR(order.roundOff ?? 0)}</div>}
          <div className="oi-grand"><span>Invoice total</span> {formatINR(order.totalAmount)}</div>
        </div>
      </section>

      <p className="oi-note">Prices include GST unless shown otherwise. This is a computer-generated invoice.</p>
    </div>,
    document.body,
  );
}

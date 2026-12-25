import { useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { PosBill, StoreSettings } from '../core/models';
import './ThermalReceipt.css';
import { formatMoney, formatQty, formatReceiptDate, paymentLabel, summariseGst, totalUnits } from './receiptFormat';

interface ReceiptProps {
  bill: PosBill;
  store: StoreSettings | null;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }): ReactElement {
  return (
    <div className={strong ? 'tr-row tr-strong' : 'tr-row'}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/**
 * The 80mm receipt. The paper is 80mm wide with 4mm margins, so the printable width is 72mm, and everything is plain
 * black on white: thermal printers have no grey, and fainter text prints as a smudge.
 */
export function ThermalReceipt({ bill, store }: ReceiptProps): ReactElement {
  const interState = bill.igstAmount > 0;
  const gstRows = summariseGst(bill.items, interState);
  const due = bill.dueAmount ?? 0;
  const cash = bill.payments.filter((payment) => payment.tenderedAmount != null);
  const cashGiven = cash.reduce((sum, payment) => sum + (payment.tenderedAmount ?? 0), 0);
  const change = cash.reduce((sum, payment) => sum + (payment.tenderedAmount ?? 0) - payment.amount, 0);
  const paid = bill.paidAmount ?? Math.max(0, bill.totalAmount - due);

  return (
    <div className="tr-paper">
      <header className="tr-center">
        <div className="tr-store">{store?.storeName || 'ShopZone'}</div>
        {store?.legalName && store.legalName !== store?.storeName && <div className="tr-meta">{store.legalName}</div>}
        {store?.tagline && <div>{store.tagline}</div>}
        {store?.address && <div>{store.address}</div>}
        {store?.phone && <div>Ph: {store.phone}</div>}
        {store?.gstin && <div>GSTIN: {store.gstin}</div>}
      </header>

      <hr className="tr-rule" />
      <div className="tr-center tr-title">{bill.status === 'VOIDED' ? '*** VOIDED ***' : 'TAX INVOICE'}</div>
      {bill.status === 'RETURNED' && <div className="tr-center tr-strong">*** RETURNED ***</div>}
      <div className="tr-info">
        <Row label="Bill No" value={bill.billNumber} />
        <Row label="Date" value={formatReceiptDate(bill.createdAt)} />
        {bill.customerName && <Row label="Customer" value={bill.customerName} />}
        {bill.buyerGstin && <Row label="Buyer GSTIN" value={bill.buyerGstin} />}
      </div>

      <hr className="tr-rule" />
      <table className="tr-items">
        <thead>
          <tr>
            <th>S.No</th>
            <th>Product</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Tax</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, idx) => (
            <tr key={item.id}>
              <td>{idx + 1}</td>
              <td>
                <div className="tr-item-name">{item.productName}</div>
                {(item.hsnCode || item.discountAmount > 0) && (
                  <div className="tr-meta">
                    {[
                      item.hsnCode ? `HSN:${item.hsnCode}` : '',
                      item.discountAmount > 0 ? `Disc:-${formatMoney(item.discountAmount)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </div>
                )}
              </td>
              <td>{formatQty(item.qty)}</td>
              <td>{formatMoney(item.unitPrice)}</td>
              <td>{formatMoney(item.taxAmount)}</td>
              <td className="tr-strong">{formatMoney(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <hr className="tr-rule" />
      <Row label="Items / Qty" value={`${bill.items.length} / ${formatQty(totalUnits(bill.items))}`} />
      <Row label="Taxable Value" value={formatMoney(bill.subtotal)} />
      {bill.cgstAmount > 0 && <Row label="CGST" value={formatMoney(bill.cgstAmount)} />}
      {bill.sgstAmount > 0 && <Row label="SGST" value={formatMoney(bill.sgstAmount)} />}
      {bill.igstAmount > 0 && <Row label="IGST" value={formatMoney(bill.igstAmount)} />}
      {bill.discountAmount > 0 && <Row label="Discount" value={`-${formatMoney(bill.discountAmount)}`} />}
      {bill.roundOff !== 0 && <Row label="Round Off" value={formatMoney(bill.roundOff)} />}

      <hr className="tr-rule tr-double" />
      <div className="tr-row tr-total">
        <span>TOTAL (Rs)</span>
        <span>{formatMoney(bill.totalAmount)}</span>
      </div>
      <hr className="tr-rule tr-double" />

      {bill.discountAmount > 0 && (
        <div className="tr-center tr-strong">You saved Rs {formatMoney(bill.discountAmount)}</div>
      )}
      {bill.couponCode && <div className="tr-center">Coupon: {bill.couponCode}</div>}

      {/* Credit is shown once, as BALANCE DUE below, not also as a payment line. */}
      {bill.payments
        .filter((payment) => payment.method !== 'KHATA_CREDIT')
        .map((payment) => (
          <Row key={payment.id} label={paymentLabel(payment.method)} value={formatMoney(payment.amount)} />
        ))}
      {change > 0 && (
        <>
          <Row label="Cash given" value={formatMoney(cashGiven)} />
          <Row label="Change" value={formatMoney(change)} />
        </>
      )}
      {(bill.payments.length > 0 || paid > 0 || due > 0) && (
        <Row label="Paid now" value={formatMoney(paid)} strong />
      )}
      <div className={due > 0 ? 'tr-due' : undefined}>
        <Row label={due > 0 ? 'BALANCE DUE' : 'Balance'} value={formatMoney(due)} strong={due > 0} />
      </div>

      {gstRows.length > 0 && (
        <>
          <hr className="tr-rule" />
          <table className="tr-gst">
            <thead>
              <tr>
                <th>GST</th>
                <th>Taxable</th>
                {interState ? (
                  <th>IGST</th>
                ) : (
                  <>
                    <th>CGST</th>
                    <th>SGST</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {gstRows.map((row) => (
                <tr key={row.rate}>
                  <td>{formatQty(row.rate)}%</td>
                  <td>{formatMoney(row.taxable)}</td>
                  {interState ? (
                    <td>{formatMoney(row.igst)}</td>
                  ) : (
                    <>
                      <td>{formatMoney(row.cgst)}</td>
                      <td>{formatMoney(row.sgst)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <hr className="tr-rule" />
      <footer className="tr-center">
        {store?.upiId && <div>UPI: {store.upiId}</div>}
        {bill.verificationHash && <div className="tr-meta">Verify: {bill.verificationHash.slice(0, 16)}</div>}
        {store?.footerNote && <div>{store.footerNote}</div>}
        <div className="tr-strong tr-thanks">Thank you! Visit again.</div>
      </footer>
      <div className="tr-cut" aria-hidden="true" />
    </div>
  );
}

const PX_PER_MM = 96 / 25.4;

/**
 * Prints the receipt on its own. While it is mounted the page's own content is hidden for printing and this copy
 * (a direct child of <body>) is printed on an 80mm-wide page, so nothing else on the screen ends up on the roll.
 *
 * Chrome rejects `size: 80mm auto` and falls back to a full A4/Letter sheet, so the page height is measured from the
 * rendered receipt and written into the `@page` rule: the roll feeds exactly one receipt, no more.
 */
export function ThermalPrintPortal({ bill, store }: ReceiptProps): ReactElement {
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.body.classList.add('print-thermal');
    return () => document.body.classList.remove('print-thermal');
  }, []);

  // Measured again for every bill; two spare millimetres keep rounding from spilling onto a second page.
  useLayoutEffect(() => {
    const paper = sheet.current?.querySelector('.tr-paper');
    if (!paper) return undefined;
    const heightMm = Math.ceil(paper.getBoundingClientRect().height / PX_PER_MM) + 2;
    const rule = document.createElement('style');
    rule.textContent = `@page thermal { size: 80mm ${heightMm}mm; margin: 0; }`;
    document.head.appendChild(rule);
    return () => rule.remove();
  }, [bill, store]);

  return createPortal(
    <div className="tr-print-only" ref={sheet}>
      <ThermalReceipt bill={bill} store={store} />
    </div>,
    document.body,
  );
}

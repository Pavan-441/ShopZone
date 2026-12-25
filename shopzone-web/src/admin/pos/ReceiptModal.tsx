import { useLang } from '../../context/LanguageContext';
import { useSettings } from '../../context/SettingsContext';
import { formatINR, type PosBill } from '../../core/models';
import { ThermalPrintPortal, ThermalReceipt } from '../ThermalReceipt';
import { buildWhatsAppUrl } from './billing';

export type ReceiptMode = 'thermal' | 'a4';

interface Props {
  bill: PosBill;
  mode: ReceiptMode;
  onModeChange: (mode: ReceiptMode) => void;
  onClose: () => void;
}

/** The finished bill, to print on an 80mm roll or A4, or to send on WhatsApp. */
export function ReceiptModal({ bill, mode, onModeChange, onClose }: Props) {
  const { settings } = useSettings();
  const { t } = useLang();
  return (
    <div className="backdrop" role="dialog" aria-modal="true">
      <div className={`modal ${mode === 'thermal' ? '' : 'a4-sheet'}`} style={{ maxWidth: mode === 'thermal' ? 500 : 760, width: '95vw' }}>
        <div className="card-head no-print wrap" style={{ gap: 8 }}>
          <h3>{mode === 'thermal' ? '80mm Thermal Receipt' : 'A4 Tax Invoice'}</h3>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'thermal' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => onModeChange('thermal')}
            >
              80mm Thermal
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'a4' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => onModeChange('a4')}
            >
              A4 Invoice
            </button>
            <button type="button" className="btn btn-accent btn-sm" onClick={() => window.print()}>
              <i className="fas fa-print" /> Print
            </button>
            <a
              href={buildWhatsAppUrl(bill, settings?.storeName)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ background: '#25D366', color: '#fff', textDecoration: 'none' }}
            >
              <i className="fab fa-whatsapp" /> {t('pos.shareWhatsapp')}
            </a>
            <button type="button" className="icon-btn" onClick={onClose}>
              <i className="fas fa-xmark" />
            </button>
          </div>
        </div>
        {mode === 'thermal' ? (
          <>
            <div className="tr-stage">
              <ThermalReceipt bill={bill} store={settings} />
            </div>
            <ThermalPrintPortal bill={bill} store={settings} />
          </>
        ) : (
          <div className="card-body stack" style={{ gap: 12 }}>
            <div className="spread" style={{ borderBottom: '2px solid var(--border-strong)', paddingBottom: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>{settings?.legalName || settings?.storeName || 'ShopZone'}</h2>
                {settings?.address && <div className="subtle">{settings.address}</div>}
                <div className="subtle">
                  {settings?.phone ? `Ph: ${settings.phone}` : ''} {settings?.gstin ? `· GSTIN: ${settings.gstin}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <strong>TAX INVOICE</strong>
                <div>{bill.billNumber}</div>
                <div className="subtle">{new Date(bill.createdAt).toLocaleString()}</div>
              </div>
            </div>
            {(bill.customerName || bill.buyerGstin) && (
              <div style={{ fontSize: '0.9rem' }}>
                <strong>Billed To:</strong> {bill.customerName || 'Walk-in'}{' '}
                {bill.buyerGstin ? `· GSTIN: ${bill.buyerGstin}` : ''}
              </div>
            )}
            <table className="table">
              <thead>
                <tr><th>S.No</th><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST %</th><th>Tax</th><th>Total</th></tr>
              </thead>
              <tbody>
                {bill.items.map((item, idx) => (
                  <tr key={item.id}>
                    <td>{idx + 1}</td>
                    <td>{item.productName}</td>
                    <td>{item.hsnCode || '—'}</td>
                    <td>{item.qty}</td>
                    <td>{formatINR(item.unitPrice)}</td>
                    <td>{item.gstRate}%</td>
                    <td>{formatINR(item.taxAmount)}</td>
                    <td><strong>{formatINR(item.lineTotal)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <div className="subtle" style={{ fontSize: '0.85rem' }}>
                {settings?.upiId && <div>UPI ID: {settings.upiId}</div>}
                {settings?.footerNote && <div>{settings.footerNote}</div>}
              </div>
              <div className="price-rows" style={{ minWidth: 240 }}>
                <div className="spread"><span>Taxable</span><span>{formatINR(bill.subtotal)}</span></div>
                {bill.cgstAmount > 0 && <div className="spread"><span>CGST</span><span>{formatINR(bill.cgstAmount)}</span></div>}
                {bill.sgstAmount > 0 && <div className="spread"><span>SGST</span><span>{formatINR(bill.sgstAmount)}</span></div>}
                {bill.igstAmount > 0 && <div className="spread"><span>IGST</span><span>{formatINR(bill.igstAmount)}</span></div>}
                <div className="spread price-total"><span>Grand Total</span><span>{formatINR(bill.totalAmount)}</span></div>
                <div className="spread">
                  <span>Settled Now</span>
                  <span>{formatINR(bill.paidAmount ?? Math.max(0, bill.totalAmount - (bill.dueAmount ?? 0)))}</span>
                </div>
                <div className="spread" style={{ color: (bill.dueAmount ?? 0) > 0 ? 'var(--danger)' : undefined }}>
                  <strong>Balance Due</strong>
                  <strong>{formatINR(bill.dueAmount ?? 0)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import {
  errorMessage,
  formatINR,
  type BalanceSheetReport,
  type GstReport,
  type GstReportRow,
  type Gstr2aEntry,
  type Gstr2aReconcileResponse,
  type LedgerBookResponse,
  type PnlReport,
} from '../core/models';

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function AdminReportsPage() {
  const toast = useToast();
  const { can } = useSettings();
  const [pnl, setPnl] = useState<PnlReport | null>(null);
  const [gst, setGst] = useState<GstReport | null>(null);
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetReport | null>(null);
  const [ledgerBook, setLedgerBook] = useState<LedgerBookResponse | null>(null);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [ledgerPartyType, setLedgerPartyType] = useState('ALL');
  const [month, setMonth] = useState<string>(currentMonthValue);
  const [statement, setStatement] = useState<'POS' | 'ONLINE'>('POS');
  const [loadingPnl, setLoadingPnl] = useState(true);
  const [loadingGst, setLoadingGst] = useState(true);
  const [gstr2aJson, setGstr2aJson] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<Gstr2aReconcileResponse | null>(null);
  // Load errors are shown once, in the page, instead of as a toast per request.
  const [loadError, setLoadError] = useState<string | null>(null);
  const noteError = (err: unknown, fallback: string) => setLoadError((prev) => prev ?? errorMessage(err, fallback));

  useEffect(() => {
    Promise.all([
      can('profitReport.view') ? api.getPnlReport() : null,
      can('balanceSheet.view') ? api.getBalanceSheet() : null,
    ])
      .then(([p, bs]) => {
        setPnl(p);
        setBalanceSheet(bs);
      })
      .catch((err) => noteError(err, 'Failed to load financial reports'))
      .finally(() => setLoadingPnl(false));
  }, []);

  useEffect(() => {
    if (!can('ledgerBook.view')) return;
    api
      .getLedgerBook({ from: ledgerFrom || undefined, to: ledgerTo || undefined, partyType: ledgerPartyType })
      .then(setLedgerBook)
      .catch((err) => noteError(err, 'Failed to load ledger book'));
  }, [ledgerFrom, ledgerTo, ledgerPartyType]);

  useEffect(() => {
    if (!can('gstReport.view')) return;
    setLoadingGst(true);
    api
      .getGstReport(month)
      .then(setGst)
      .catch((err) => noteError(err, 'Failed to load GST report'))
      .finally(() => setLoadingGst(false));
  }, [month]);

  const downloadEinvoiceJson = async (row: GstReportRow) => {
    if (!row.id) return;
    try {
      const source = row.source === 'POS' ? 'POS' : 'ORDER';
      const payload = await api.getEinvoiceJson(source, row.id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `einvoice-${row.invoiceNumber}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded NIC E-Invoice JSON for ${row.invoiceNumber}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to download E-Invoice JSON'));
    }
  };

  const generateEwayIrn = async (row: GstReportRow) => {
    if (!row.id) return;
    const ewayBillNo = window.prompt('E-way bill number from the government portal (12 digits, blank to clear)', row.ewayBillNo ?? '');
    if (ewayBillNo === null) return;
    const irn = window.prompt('IRN from the government portal (64 characters, blank to clear)', row.irn ?? '');
    if (irn === null) return;
    try {
      const source = row.source === 'POS' ? 'POS' : 'ORDER';
      await api.savePortalNumbers(source, row.id, { ewayBillNo: ewayBillNo.trim(), irn: irn.trim() });
      toast.success('Portal numbers saved');
      const refreshed = await api.getGstReport(month);
      setGst(refreshed);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the numbers'));
    }
  };

  const loadSampleGstr2a = () => {
    const sample: Gstr2aEntry[] = [
      {
        supplierGstin: '36AABCU9603R1ZM',
        supplierBillNo: 'INV-2026-01',
        billDate: `${month}-05`,
        taxableAmount: 10000,
        taxAmount: 1800,
        totalAmount: 11800,
      },
      {
        supplierGstin: '29AAACB1234F1Z5',
        supplierBillNo: 'SUP-998',
        billDate: `${month}-12`,
        taxableAmount: 25000,
        taxAmount: 4500,
        totalAmount: 29500,
      },
    ];
    setGstr2aJson(JSON.stringify(sample, null, 2));
  };

  const runGstr2aReconcile = async () => {
    setReconciling(true);
    try {
      const parsed = JSON.parse(gstr2aJson || '[]') as unknown;
      const entries = Array.isArray(parsed) ? (parsed as Gstr2aEntry[]) : [];
      const res = await api.reconcileGstr2a({ month, entries });
      setReconcileResult(res);
      toast.success(`Reconciled: ${res.summary.matched} matched, ${res.summary.mismatched} mismatched`);
    } catch (err) {
      toast.error(errorMessage(err, 'Invalid GSTR-2A JSON or reconciliation failed'));
    } finally {
      setReconciling(false);
    }
  };

  const exportGstCsv = (rows = gst?.rows ?? [], fileName = `gstr-summary-${gst?.month ?? month}.csv`) => {
    if (!gst || rows.length === 0) {
      toast.info('No invoices to export for this month.');
      return;
    }
    const headers = [
      'Source',
      'Invoice Number',
      'Date',
      'Buyer GSTIN',
      'Place of Supply',
      'Taxable Amount',
      'CGST',
      'SGST',
      'IGST',
      'Total Tax',
      'Total Amount',
    ];
    const escape = (v: string | number | null | undefined) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.source,
          r.invoiceNumber,
          r.date.slice(0, 10),
          r.buyerGstin ?? '',
          r.placeOfSupply,
          r.taxableAmount.toFixed(2),
          r.cgstAmount.toFixed(2),
          r.sgstAmount.toFixed(2),
          r.igstAmount.toFixed(2),
          r.totalTax.toFixed(2),
          r.totalAmount.toFixed(2),
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <h1>Financial Reports, Balance Sheet &amp; Ledger Book</h1>
      {loadError && (
        <div className="alert error">
          <i className="fas fa-circle-exclamation" /> {loadError}
        </div>
      )}

      {/* P&L Section */}
      {can('profitReport.view') && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Profit &amp; Loss Breakdown</h2>
              <p className="subtle">Combined Online Orders &amp; POS Retail Sales</p>
            </div>
            {pnl && (
              <span className={`badge ${pnl.grossMarginPct >= 15 ? 'success' : 'warning'}`}>
                Margin: {pnl.grossMarginPct}%
              </span>
            )}
          </div>
          <div className="card-body stack" style={{ gap: 16 }}>
            {loadingPnl ? (
              <div className="skeleton" style={{ height: 120 }} />
            ) : pnl ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                  <div className="card card-pad stack">
                    <span className="subtle">Total Revenue</span>
                    <strong>{formatINR(pnl.totalRevenue)}</strong>
                    <span className="subtle">Online {formatINR(pnl.onlineRevenue)} · POS {formatINR(pnl.posRevenue)}</span>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">Total Cost (COGS)</span>
                    <strong>{formatINR(pnl.totalCost)}</strong>
                    <span className="subtle">Online {formatINR(pnl.onlineCost)} · POS {formatINR(pnl.posCost)}</span>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">Gross Profit</span>
                    <strong style={{ color: pnl.grossProfit >= 0 ? 'var(--green-600, #16a34a)' : 'var(--red-600, #dc2626)' }}>
                      {formatINR(pnl.grossProfit)}
                    </strong>
                    <span className="subtle">{pnl.grossMarginPct}% gross margin</span>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">Inventory Risk</span>
                    <strong>{formatINR(pnl.expiringSoonValue)}</strong>
                    <span className="subtle">{pnl.lowStockCount} low-stock SKU(s)</span>
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Revenue</th>
                        <th>Cost</th>
                        <th>Gross Profit</th>
                        <th>Margin %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pnl.byCategory.map((c) => (
                        <tr key={c.category}>
                          <td><strong>{c.category}</strong></td>
                          <td>{formatINR(c.revenue)}</td>
                          <td>{formatINR(c.cost)}</td>
                          <td>{formatINR(c.profit)}</td>
                          <td>{c.marginPct}%</td>
                        </tr>
                      ))}
                      {pnl.byCategory.length === 0 && (
                        <tr>
                          <td colSpan={5} className="muted">No sales recorded yet.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="muted">Unable to load P&amp;L report.</p>
            )}
          </div>
        </section>
      )}

      {/* GST Summary Section */}
      {can('gstReport.view') && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>GST Summary (GSTR-1 / GSTR-3B)</h2>
              <p className="subtle">Monthly tax liability across Online &amp; POS invoices</p>
            </div>
            <div className="row" style={{ gap: 10 }}>
              <input
                type="month"
                className="input"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label="Select GST month"
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => exportGstCsv()} disabled={!gst || gst.rows.length === 0}>
                <i className="fas fa-file-csv" /> Export GSTR CSV
              </button>
            </div>
          </div>
          <div className="card-body stack" style={{ gap: 16 }}>
            {loadingGst ? (
              <div className="skeleton" style={{ height: 140 }} />
            ) : gst ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  <div className="card card-pad stack">
                    <span className="subtle">Invoices</span>
                    <strong>{gst.orderCount + gst.posBillCount}</strong>
                    <span className="subtle">{gst.orderCount} Online · {gst.posBillCount} POS</span>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">Taxable Value</span>
                    <strong>{formatINR(gst.totalTaxable)}</strong>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">CGST + SGST</span>
                    <strong>{formatINR(gst.totalCgst + gst.totalSgst)}</strong>
                    <span className="subtle">{formatINR(gst.totalCgst)} + {formatINR(gst.totalSgst)}</span>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">IGST</span>
                    <strong>{formatINR(gst.totalIgst)}</strong>
                  </div>
                  <div className="card card-pad stack">
                    <span className="subtle">Total Tax / Grand Total</span>
                    <strong>{formatINR(gst.totalTax)}</strong>
                    <span className="subtle">Gross: {formatINR(gst.totalAmount)}</span>
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Buyer GSTIN</th>
                        <th>POS State</th>
                        <th>Taxable</th>
                        <th>CGST</th>
                        <th>SGST</th>
                        <th>IGST</th>
                        <th>Total</th>
                        <th>E-Invoice / E-Way</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gst.rows.map((r) => (
                        <tr key={`${r.source}-${r.invoiceNumber}`}>
                          <td><span className={`badge ${r.source === 'POS' ? 'info' : 'success'}`}>{r.source}</span></td>
                          <td><strong>{r.invoiceNumber}</strong></td>
                          <td>{new Date(r.date).toLocaleDateString('en-IN')}</td>
                          <td>{r.buyerGstin || 'B2C'}</td>
                          <td>{r.placeOfSupply}</td>
                          <td>{formatINR(r.taxableAmount)}</td>
                          <td>{formatINR(r.cgstAmount)}</td>
                          <td>{formatINR(r.sgstAmount)}</td>
                          <td>{formatINR(r.igstAmount)}</td>
                          <td>
                            <strong>{formatINR(r.totalAmount)}</strong>
                            {r.totalAmount > 50000 && (
                              <span className="badge warning" style={{ marginLeft: 6 }}>E-Way Req</span>
                            )}
                          </td>
                          <td>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              {r.id != null && r.source !== 'CREDIT_NOTE' && (
                                <>
                                  {can('einvoice.view') && (
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-sm"
                                      onClick={() => void downloadEinvoiceJson(r)}
                                    >
                                      E-Invoice JSON
                                    </button>
                                  )}
                                  {can('einvoice.update') && (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => void generateEwayIrn(r)}
                                    >
                                      Enter portal numbers
                                    </button>
                                  )}
                                </>
                              )}
                              {r.ewayBillNo && <span className="badge success">{r.ewayBillNo}</span>}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {gst.rows.length === 0 && (
                        <tr>
                          <td colSpan={11} className="muted">No invoices for {gst.month}.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="muted">Unable to load GST report.</p>
            )}
          </div>
        </section>
      )}

      {/* Sales statements: POS and online sales are separate GST series, so each has its own register and totals */}
      {gst && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h2>Sales Statements</h2>
              <p className="subtle">
                POS bills and online invoices are separate series, each with its own register for {gst.month}
              </p>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <div className="row" role="tablist" aria-label="Sales statement" style={{ gap: 4 }}>
                {(['POS', 'ONLINE'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={statement === s}
                    className={`btn btn-sm ${statement === s ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setStatement(s)}
                  >
                    {s === 'POS' ? 'POS sales' : 'Online sales'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  exportGstCsv(
                    gst.rows.filter((r) => r.source === statement),
                    `${statement === 'POS' ? 'pos' : 'online'}-sales-${gst.month}.csv`,
                  )
                }
              >
                <i className="fas fa-file-csv" /> Export {statement === 'POS' ? 'POS' : 'online'} statement
              </button>
            </div>
          </div>
          {(() => {
            const rows = gst.rows.filter((r) => r.source === statement);
            const sum = (pick: (r: (typeof rows)[number]) => number) =>
              Math.round(rows.reduce((t, r) => t + pick(r), 0) * 100) / 100;
            return (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{statement === 'POS' ? 'Bill no.' : 'Invoice no.'}</th>
                      <th>Date</th>
                      <th>Buyer</th>
                      <th>Taxable</th>
                      <th>CGST</th>
                      <th>SGST</th>
                      <th>IGST</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={`${r.source}-${r.invoiceNumber}`}>
                        <td><strong>{r.invoiceNumber}</strong></td>
                        <td>{new Date(r.date).toLocaleDateString('en-IN')}</td>
                        <td>{r.buyerGstin || 'B2C'}</td>
                        <td>{formatINR(r.taxableAmount)}</td>
                        <td>{formatINR(r.cgstAmount)}</td>
                        <td>{formatINR(r.sgstAmount)}</td>
                        <td>{formatINR(r.igstAmount)}</td>
                        <td>{formatINR(r.totalAmount)}</td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="muted">
                          No {statement === 'POS' ? 'POS bills' : 'online invoices'} in {gst.month}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {rows.length > 0 && (
                    <tfoot>
                      <tr>
                        <th colSpan={3}>{rows.length} {statement === 'POS' ? 'bills' : 'invoices'}</th>
                        <th>{formatINR(sum((r) => r.taxableAmount))}</th>
                        <th>{formatINR(sum((r) => r.cgstAmount))}</th>
                        <th>{formatINR(sum((r) => r.sgstAmount))}</th>
                        <th>{formatINR(sum((r) => r.igstAmount))}</th>
                        <th>{formatINR(sum((r) => r.totalAmount))}</th>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            );
          })()}
        </section>
      )}

      {/* Balance Sheet Section */}
      {balanceSheet && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Balance Sheet</h2>
              <p className="subtle">As of {new Date(balanceSheet.asOf).toLocaleString()}</p>
            </div>
            <button type="button" className="btn btn-outline btn-sm no-print" onClick={() => window.print()}>
              <i className="fas fa-print" /> Print Statement
            </button>
          </div>
          <div className="card-body form-grid" style={{ gap: 16 }}>
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ marginTop: 0 }}>Assets</h3>
              <div className="price-rows">
                <div className="spread"><span>Cash &amp; Bank Collected</span><strong>{formatINR(balanceSheet.assets.cashAndBank)}</strong></div>
                <div className="spread"><span>Inventory Stock Value (Cost)</span><strong>{formatINR(balanceSheet.assets.inventoryValuation)}</strong></div>
                <div className="spread"><span>Customer Receivables (Balance Due)</span><strong>{formatINR(balanceSheet.assets.customerReceivables)}</strong></div>
                <div className="spread price-total"><span>Total Assets</span><span>{formatINR(balanceSheet.assets.totalAssets)}</span></div>
              </div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ marginTop: 0 }}>Liabilities &amp; Equity</h3>
              <div className="price-rows">
                <div className="spread"><span>Supplier Payables</span><strong>{formatINR(balanceSheet.liabilities.supplierPayables)}</strong></div>
                <div className="spread"><span>Customer Credit Notes / Advances</span><strong>{formatINR(balanceSheet.liabilities.customerAdvances)}</strong></div>
                <div className="spread"><span>Total Liabilities</span><strong>{formatINR(balanceSheet.liabilities.totalLiabilities)}</strong></div>
                <div className="spread price-total"><span>Net Equity (Assets − Liabilities)</span><span>{formatINR(balanceSheet.equity.netEquity)}</span></div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Ledger Book / Daybook Statements */}
      {can('ledgerBook.view') && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h2>Ledger Book &amp; Statements</h2>
              <p className="subtle">Unified Daybook across Sales, Customer Credit &amp; Supplier Ledgers</p>
            </div>
            <div className="row wrap no-print" style={{ gap: 8 }}>
              <input type="date" className="input" value={ledgerFrom} onChange={(e) => setLedgerFrom(e.target.value)} style={{ width: 150, minHeight: 36 }} />
              <input type="date" className="input" value={ledgerTo} onChange={(e) => setLedgerTo(e.target.value)} style={{ width: 150, minHeight: 36 }} />
              <select className="input" value={ledgerPartyType} onChange={(e) => setLedgerPartyType(e.target.value)} style={{ width: 150, minHeight: 36 }}>
                <option value="ALL">All Entries</option>
                <option value="SALES">Sales Only</option>
                <option value="CUSTOMER">Customer Credit</option>
                <option value="SUPPLIER">Supplier Payables</option>
              </select>
            </div>
          </div>
          <div className="card-body stack" style={{ gap: 12 }}>
            {ledgerBook && (
              <>
                <div className="row wrap" style={{ gap: 16 }}>
                  <span className="badge success">Total Credits: {formatINR(ledgerBook.totalCredits)}</span>
                  <span className="badge danger">Total Debits: {formatINR(ledgerBook.totalDebits)}</span>
                  <span className="badge info">Net Flow: {formatINR(ledgerBook.netFlow)}</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Date</th><th>Source</th><th>Voucher</th><th>Party</th><th>Mode</th><th>Type</th><th>Amount</th><th>Notes</th></tr>
                    </thead>
                    <tbody>
                      {ledgerBook.entries.slice(0, 100).map((e) => (
                        <tr key={e.id}>
                          <td className="subtle">{new Date(e.date).toLocaleDateString()}</td>
                          <td>{e.source}</td>
                          <td><code>{e.voucherNo}</code></td>
                          <td>{e.partyName}</td>
                          <td>{e.paymentMode}</td>
                          <td><span className={`badge ${e.entryType === 'CREDIT' ? 'success' : 'warning'}`}>{e.entryType}</span></td>
                          <td><strong>{formatINR(e.amount)}</strong></td>
                          <td className="subtle">{e.notes || '—'}</td>
                        </tr>
                      ))}
                      {ledgerBook.entries.length === 0 && (
                        <tr><td colSpan={8} className="muted">No ledger entries match this filter.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* GSTR-2A / 2B Auto-Reconcile */}
      {can('gstr2a.view') && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>GSTR-2A / 2B Auto-Reconcile</h2>
              <p className="subtle">Match GST Portal supplier invoices against Purchase Bills for ITC eligibility</p>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadSampleGstr2a}>
                Load Sample JSON
              </button>
              <button type="button" className="btn btn-accent btn-sm" onClick={() => void runGstr2aReconcile()} disabled={reconciling}>
                {reconciling ? 'Reconciling...' : 'Run Reconcile'}
              </button>
            </div>
          </div>
          <div className="card-body stack" style={{ gap: 16 }}>
            <div className="field">
              <label>Paste GSTR-2A / 2B JSON Entries (Array)</label>
              <textarea
                className="textarea"
                rows={5}
                placeholder='[{"supplierGstin":"36AABCU9603R1ZM","supplierBillNo":"INV-2026-01","taxableAmount":10000,"taxAmount":1800,"totalAmount":11800}]'
                value={gstr2aJson}
                onChange={(e) => setGstr2aJson(e.target.value)}
              />
            </div>

            {reconcileResult && (
              <>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <span className="badge success">Matched: {reconcileResult.summary.matched}</span>
                  <span className="badge warning">Mismatched: {reconcileResult.summary.mismatched}</span>
                  <span className="badge danger">Missing in Books: {reconcileResult.summary.missingInBooks}</span>
                  <span className="badge info">Missing in Portal: {reconcileResult.summary.missingInPortal}</span>
                  <span className="badge success">Eligible ITC: {formatINR(reconcileResult.summary.eligibleItc)}</span>
                  <span className="badge danger">At-Risk ITC: {formatINR(reconcileResult.summary.atRiskItc)}</span>
                </div>

                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Supplier GSTIN</th>
                        <th>Supplier</th>
                        <th>Bill #</th>
                        <th>Books Total</th>
                        <th>Portal Total</th>
                        <th>Tax Diff</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reconcileResult.rows.map((r, idx) => {
                        const badgeCls =
                          r.status === 'MATCHED'
                            ? 'success'
                            : r.status === 'MISMATCHED'
                              ? 'warning'
                              : r.status === 'MISSING_IN_BOOKS'
                                ? 'danger'
                                : 'info';
                        return (
                          <tr key={`${r.supplierGstin}-${r.supplierBillNo}-${idx}`}>
                            <td><span className={`badge ${badgeCls}`}>{r.status}</span></td>
                            <td><code>{r.supplierGstin}</code></td>
                            <td>{r.supplierName || '—'}</td>
                            <td><strong>{r.supplierBillNo}</strong></td>
                            <td>{r.booksTotal != null ? formatINR(r.booksTotal) : '—'}</td>
                            <td>{r.portalTotal != null ? formatINR(r.portalTotal) : '—'}</td>
                            <td>{formatINR(r.taxDiff)}</td>
                          </tr>
                        );
                      })}
                      {reconcileResult.rows.length === 0 && (
                        <tr><td colSpan={7} className="muted">No invoices to reconcile for {month}.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

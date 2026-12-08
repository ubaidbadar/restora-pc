import ORDER_TYPE_LABELS from '../constants/order_type_labels';
import PAYMENT_LABELS from '../constants/payment_labels';
import useAuthStore from '../store/auth_store';
import type Order from '../types/order';
import formatDate from './format_date';
import formatRs from './format_rs';
import formatTime from './format_time';
import lineDetails from './line_details';
import invoiceVerification from './invoice_verification';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Amounts in the item table go without "Rs", so the columns stay narrow; the totals below carry it. */
const amount = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

const line = (label: string, value: string, className = '') => `<div class="line ${className}"><span>${label}</span><span>${value}</span></div>`;

const STYLES = `
  * { box-sizing: border-box; }
  body, .receipt-sheet { width: 72mm; margin: 0 auto; padding: 4mm 0 6mm; font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #000; font-variant-numeric: tabular-nums; }
  p { margin: 0; }
  .center { text-align: center; }
  .small { font-size: 11px; color: #000; }
  .receipt { padding-top: 1mm; padding-bottom: 2mm; }
  .receipt .head { display: flex; align-items: center; gap: 1.5mm; text-align: left; }
  .receipt .logo { display: block; width: auto; height: auto; max-width: 18mm; max-height: 18mm; object-fit: contain; object-position: left center; flex-shrink: 0; filter: grayscale(1); }
  .head-details { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .name { font-size: 16px; font-weight: 700; }
  .head p + p { margin-top: 0.25mm; }
  .rule { margin: 3mm 0; border: 0; border-top: 1px dashed #000; }
  .receipt { --divider-gap: 1.5mm; }
  .receipt .rule { margin: var(--divider-gap) 0; }
  .token { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; }
  .token b { font-size: 22px; }
  .line { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; margin-top: 0.5mm; }
  .line span:first-child { color: #000; }
  .line span:last-child { text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th { padding-bottom: 1mm; border-bottom: 1px solid #000; font-size: 11px; font-weight: 700; text-align: left; text-transform: uppercase; letter-spacing: 0.04em; }
  td { padding: 1.5mm 0 0; vertical-align: top; }
  .receipt th { padding-bottom: var(--divider-gap); }
  .receipt tbody tr:first-child td { padding-top: var(--divider-gap); }
  .num { padding-left: 3.5mm; text-align: right; white-space: nowrap; }
  small { display: block; color: #000; font-size: 11px; }
  .note { font-style: italic; }
  .totals .line span:first-child { color: #000; }
  .grand { margin-top: var(--divider-gap, 1.5mm); padding-top: var(--divider-gap, 1.5mm); border-top: 2px solid #000; font-size: 16px; font-weight: 700; }
  .totals { position: relative; isolation: isolate; }
  /* The central lane exists independently of the stamp, keeping totals readable. */
  .totals-breakdown { position: relative; min-height: 15mm; display: flex; flex-direction: column; justify-content: center; gap: 0.5mm; }
  .totals-breakdown.has-stamp { min-height: 17mm; }
  .totals-breakdown .line { display: grid; grid-template-columns: minmax(0,1fr) 28mm minmax(0,1fr); gap: 0; margin-top: 0; }
  .totals-breakdown .line span:first-child { overflow-wrap: anywhere; }
  .totals-breakdown .line span:last-child { grid-column: 3; overflow-wrap: anywhere; }
  .stamp { position: absolute; top: 50%; left: 50%; z-index: 1; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 1px; width: 25mm; padding: 2.8mm 1.75mm 3.1mm; border: 1.5px solid #000; border-radius: 1mm; transform: translate(-50%, -50%) rotate(-12deg); text-align: center; text-transform: uppercase; white-space: nowrap; opacity: .72; }
  .totals > .line { position: relative; z-index: 1; }
  .stamp b { display: block; font-size: 17px; line-height: 1; letter-spacing: 0.10em; }
  .stamp span { display: block; font-size: 9px; font-weight: 700; letter-spacing: 0.04em; line-height: 1; white-space: nowrap; }
  .footer { margin-top: 2mm; }
  .footer p + p { margin-top: 1mm; }
  .verification { margin-top: 3mm; overflow-wrap: anywhere; }
  .verification svg { display: block; width: 30mm; height: 30mm; margin: 0 auto 1mm; }
  .kitchen td { padding-top: 2mm; font-size: 15px; }
  .kitchen small { font-size: 13px; color: #000; }
  .kitchen .qty { width: 10mm; font-weight: 700; }
`;

/**
 * Prints an order on an 80 mm receipt printer through the browser's print dialog: the kitchen slip (what to cook, big,
 * no prices) or the customer's receipt. Optional lines (tax numbers, branch phone, closing line) are left off while empty.
 */
export interface ReceiptHeader {
  restaurant?: string;
  logo?: string;
  branch?: string;
  phone?: string;
  ntn?: string;
  strn?: string;
  footer?: string;
  showVerificationQr?: boolean;
}

export function buildPrintHtml(order: Order, kind: 'kitchen' | 'receipt', width: 32 | 48 = 48, override?: ReceiptHeader) {
  const workplace = useAuthStore.getState().me?.workplace;
  const settings = workplace?.settings;
  const branch = workplace?.branch;
  const receipt = settings?.receipt ?? {};
  const isReceipt = kind === 'receipt';
  const where = [ORDER_TYPE_LABELS[order.type], order.tableName && `Table ${order.tableName}`].filter(Boolean).join(' · ');
  const address = order.type === 'delivery' ? [order.area, order.address].filter(Boolean).join(', ') : '';
  const join = (parts: (string | undefined)[], separator: string) => parts.filter(Boolean).join(separator);

  const receiptHeader = override ?? {
    restaurant: workplace?.restaurant.name,
    logo: workplace?.restaurant.logo,
    branch: branch ? join([branch.name, branch.address, branch.area, branch.city], ', ') : undefined,
    phone: branch?.phone,
    ntn: receipt.ntn,
    strn: receipt.strn,
    footer: receipt.footer,
    showVerificationQr: receipt.showVerificationQr === true,
  };
  const header = isReceipt
    ? [
        receiptHeader.logo && `<img class="logo" src="${escape(receiptHeader.logo.startsWith('/uploads/') ? 'https://restora.live' + receiptHeader.logo : receiptHeader.logo)}" alt="">`,
        '<div class="head-details">',
        `<p class="name">${escape(receiptHeader.restaurant ?? '')}</p>`,
        receiptHeader.branch && `<p class="small">${escape(receiptHeader.branch)}</p>`,
        receiptHeader.phone && `<p class="small">${escape(receiptHeader.phone)}</p>`,
        (receiptHeader.ntn || receiptHeader.strn) && `<p class="small">${escape(join([receiptHeader.ntn && `NTN ${receiptHeader.ntn}`, receiptHeader.strn && `STRN ${receiptHeader.strn}`], ' · '))}</p>`,
        '</div>',
      ]
    : ['<p class="name">KITCHEN</p>'];

  const details = [
    ['Date', `${formatDate(order.createdAt)}, ${formatTime(order.createdAt)}`],
    order.customer && ['Customer', order.customer.name],
    isReceipt && order.customer?.phone && ['Phone', order.customer.phone],
    address && ['Address', address],
    order.rider && ['Rider', order.rider],
  ]
    .filter((entry): entry is string[] => Boolean(entry))
    .map(([label, value]) => line(label ?? '', escape(value ?? '')))
    .join('');

  const rows = order.items
    .map((item) => {
      const extra = [lineDetails(item) && `<small>${escape(lineDetails(item))}</small>`, item.note && `<small class="note">“${escape(item.note)}”</small>`].filter(Boolean).join('');
      return isReceipt
        ? `<tr><td>${escape(item.name)}${extra}</td><td class="num">${item.qty}</td><td class="num">${amount.format(item.price)}</td><td class="num">${amount.format(item.price * item.qty)}</td></tr>`
        : `<tr><td class="qty">${item.qty}×</td><td>${escape(item.name)}${extra}</td></tr>`;
    })
    .join('');
  const columns = isReceipt ? '<th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>' : '<th class="qty">Qty</th><th>Item</th>';

  const stamp = order.paymentStatus === 'paid' && !order.paymentPendingSync && !order.pendingSync && order.status !== 'cancelled' && !order.cancellation ? `<div class="stamp"><b>Paid</b>${order.paymentMethod ? `<span>${order.paymentMethod === 'bank' ? 'Bank' : PAYMENT_LABELS[order.paymentMethod]}</span>` : ''}</div>` : '';
  const receiptStatus = order.status === 'cancelled' || order.cancellation ? 'CANCELLED' : order.paymentPendingSync ? 'PAYMENT AWAITING SYNC' : order.pendingSync && order.paymentStatus === 'paid' ? 'ORDER AWAITING SYNC' : order.paymentStatus === 'khata' ? 'ON ACCOUNT (KHATA)' : '';
  const printed = new Date().toISOString();
  const totals = isReceipt
    ? `<hr class="rule">
      <div class="totals">
        <div class="totals-breakdown${stamp ? ' has-stamp' : ''}">
        ${stamp}
        ${line('Subtotal', formatRs(order.subtotal))}
        ${order.discount ? line('Discount', `− ${formatRs(order.discount)}`) : ''}
        ${order.paymentMethod ? line(`Tax (${order.taxRate}%)`, formatRs(order.tax)) : line('Tax', 'Added when paid')}
        ${order.deliveryFee ? line('Delivery', formatRs(order.deliveryFee)) : ''}
        ${order.serviceCharge ? line('Service charge', formatRs(order.serviceCharge)) : ''}
        </div>
        ${line('Total', formatRs(order.total), 'grand')}
        ${receiptStatus ? `<p class="center">${receiptStatus}</p>` : ''}
      </div>
      <div class="footer center">
        <p>${escape(receiptHeader.footer || 'Thank you! Please come again.')}</p>
        <p class="small">${escape(join([order.takenBy && `Served by ${order.takenBy}`, `Printed ${formatTime(printed)}`], ' · '))}</p>
        ${receiptHeader.showVerificationQr === true ? invoiceVerification(order) : ''}
      </div>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Order #${escape(String(order.dailyToken))}</title><style>${STYLES}${width === 32 ? 'body, .receipt-sheet { width: 48mm; font-size: 12px; } .num { padding-left: 1mm; } .receipt .head { gap: 1.5mm; } .receipt .logo { max-width: 14mm; max-height: 14mm; } .receipt .name { font-size: 13px; } .receipt .small { font-size: 10px; } .token b { font-size: 18px; } .totals-breakdown { min-height: 13mm; } .totals-breakdown.has-stamp { min-height: 15mm; } .totals-breakdown .line { grid-template-columns: minmax(0,1fr) 22mm minmax(0,1fr); } .stamp { width: 19mm; padding: 2.5mm 1.3mm 2.8mm; border-width: 1.5px; } .stamp b { font-size: 14px; } .stamp span { font-size: 8px; }' : ''} td:first-child { overflow-wrap: anywhere; } .line span:last-child { overflow-wrap: anywhere; min-width: 0; }</style></head>
    <body class="${kind}">
      <div class="head center">${header.filter(Boolean).join('')}</div>
      <hr class="rule">
      <div class="token"><b>#${escape(String(order.dailyToken))}</b><span>${escape(where)}</span></div>
      ${details}
      <hr class="rule">
      <table><thead><tr>${columns}</tr></thead><tbody>${rows}</tbody></table>
      ${totals}
    </body></html>`;
}

export default function printOrder(order: Order, kind: 'kitchen' | 'receipt') {
  const html = buildPrintHtml(order, kind);
  // A hidden frame rather than a new window: no pop-up blocker, and it works in the installed app.
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:80mm;height:1px;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc || !frame.contentWindow) { frame.remove(); return; }
    void doc.fonts.ready.then(() => {
      const heightMm = Math.ceil((doc.body.getBoundingClientRect().height * 25.4) / 96) + 1;
      const page = doc.createElement('style');
      page.textContent = '@page { size: 80mm ' + heightMm + 'mm; margin: 0; }';
      doc.head.appendChild(page);
      frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
      frame.contentWindow?.print();
    }).catch(() => frame.remove());
  }, { once: true });
  document.body.appendChild(frame);

}

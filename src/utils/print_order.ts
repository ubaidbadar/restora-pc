import { getBrowserPaperWidth, getReceiptLayout, type ReceiptLayout } from './browser_paper_width';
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

/** Text people typed (names, address, closing line), which may be Urdu: its direction is its own, the layout's stays. */
const typed = (text: string) => `<bdi>${escape(text)}</bdi>`;

/** Amounts in the item table go without "Rs", so the columns stay narrow; the totals below carry it. */
const amount = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

const line = (label: string, value: string, className = '') => `<div class="line ${className}"><span>${label}</span><span>${value}</span></div>`;

const STYLES = `
  * { box-sizing: border-box; }
  html, .receipt-sheet { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  body, .receipt-sheet { overflow-wrap: anywhere; background: white; }
  .receipt td + td, .receipt th + th { padding-inline-start: calc(5 * var(--u)); }
  .receipt .line > span:last-child { max-width: 64%; }
  .receipt .token b { min-width: 0; overflow-wrap: anywhere; }
  tr, .grand, .verification { break-inside: avoid; }
  body, .receipt-sheet { width: 72mm; margin: 0 auto; padding: 4mm 0 6mm; font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #000; font-variant-numeric: tabular-nums; }
  p { margin: 0; }
  .center { text-align: center; }
  .small { font-size: 11px; color: #000; }
  .name { font-size: 16px; font-weight: 700; }
  .head p + p { margin-top: 0.25mm; }
  .rule { margin: 3mm 0; border: 0; border-top: 1px dashed #000; }
  .token { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; }
  .token b { font-size: 22px; }
  .line { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; margin-top: 0.5mm; }
  .line span:first-child { color: #000; }
  .line span:last-child { text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th { padding-bottom: 1mm; border-bottom: 1px solid #000; font-size: 11px; font-weight: 700; text-align: left; text-transform: uppercase; letter-spacing: 0.04em; }
  td { padding: 1.5mm 0 0; vertical-align: top; }
  .num { padding-left: 3.5mm; text-align: right; white-space: nowrap; }
  small { display: block; color: #000; font-size: 11px; }
  .note { font-style: italic; }
  .footer { margin-top: 2mm; }
  .footer p + p { margin-top: 1mm; }
  .verification { margin-top: 3mm; overflow-wrap: anywhere; }
  .verification svg { display: block; width: 30mm; height: 30mm; margin: 0 auto 1mm; }
  .kitchen td { padding-top: 2mm; font-size: 15px; }
  .kitchen small { font-size: 13px; color: #000; }
  .kitchen .qty { width: 10mm; font-weight: 700; }
  /* Approved 580px preview, proportionally scaled to the actual printable roll. */
  .receipt { --u: calc(72mm / 580); --divider-gap: calc(12 * var(--u)); --row-gap: var(--divider-gap); padding: calc(16 * var(--u)); font: calc(23 * var(--u))/1.15 Arial, sans-serif; color: #000; }
  .receipt .head { display: flex; gap: calc(8 * var(--u)); text-align: left; }
  .receipt .logo-slot { position: relative; width: calc(85 * var(--u)); flex: none; }
  .receipt .logo { position: absolute; top: 0; left: 0; height: 100%; max-width: 100%; object-fit: contain; object-position: top left; filter: grayscale(1); }
  .receipt .head-details { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .receipt .name { font-size: calc(30 * var(--u)); line-height: 1.12; font-weight: 700; margin-bottom: calc(4 * var(--u)); }
  .receipt .small, .receipt small { color: #000; font-size: calc(19 * var(--u)); }
  .receipt .head .small { font-size: calc(20 * var(--u)); line-height: 1.2; margin: 0; }
  .receipt .rule { margin: var(--divider-gap) 0; border-top: calc(2 * var(--u)) dashed #000; }
  .receipt .order-details, .receipt .totals-breakdown { display: flex; flex-direction: column; gap: var(--row-gap); }
  .receipt .line, .receipt .token { gap: calc(10 * var(--u)); margin: 0; line-height: 1.15; }
  .receipt .line span, .receipt .token span { color: #000; overflow-wrap: anywhere; min-width: 0; }
  .receipt .token b { font-size: calc(36 * var(--u)); line-height: 1; }
  .receipt table { border-collapse: separate; border-spacing: 0; table-layout: fixed; }
  .receipt col:nth-child(1) { width: 44%; }
  .receipt col:nth-child(2) { width: 11%; }
  .receipt col:nth-child(3) { width: 19%; }
  .receipt col:nth-child(4) { width: 26%; }
  .receipt th, .receipt td { text-align: right; padding: 0; line-height: 1.15; overflow-wrap: anywhere; white-space: normal; }
  .receipt td.num { font-variant-numeric: tabular-nums; font-size: .94em; }
  .receipt th:first-child, .receipt td:first-child { text-align: left; }
  .receipt th { font-size: calc(20 * var(--u)); font-weight: 700; letter-spacing: 0; padding-bottom: var(--divider-gap); border-bottom: calc(2 * var(--u)) solid #000; }
  .receipt tbody tr:first-child td { padding-top: var(--divider-gap); }
  .receipt tbody tr + tr td { padding-top: var(--row-gap); }
  .receipt .totals { position: relative; isolation: isolate; }
  .receipt .totals-breakdown { position: relative; }
  .receipt .grand { margin-top: var(--divider-gap); padding-top: var(--divider-gap); border-top: calc(3 * var(--u)) solid #000; font-size: calc(30 * var(--u)); font-weight: 700; line-height: 1.12; }
  .receipt .stamp { position: absolute; left: 50%; top: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(6 * var(--u)); width: calc(218 * var(--u)); padding: calc(36 * var(--u)) calc(24 * var(--u)); border: calc(2 * var(--u)) solid transparent; border-radius: 0; opacity: .45; transform: translate(-50%, -50%) rotate(-12deg); pointer-events: none; white-space: nowrap; font-weight: 500; z-index: 0; }
  /* Rectangular dots: five design pixels long, two thick, three apart. */
  .receipt .stamp::before { --dash: calc(5 * var(--u)); --period: calc(8 * var(--u)); --thickness: calc(2 * var(--u)); content: ""; position: absolute; inset: calc(-2 * var(--u)); background: repeating-linear-gradient(to right, #000 0 var(--dash), transparent var(--dash) var(--period)) top left / 100% var(--thickness) no-repeat, repeating-linear-gradient(to right, #000 0 var(--dash), transparent var(--dash) var(--period)) bottom left / 100% var(--thickness) no-repeat, repeating-linear-gradient(to bottom, #000 0 var(--dash), transparent var(--dash) var(--period)) top left / var(--thickness) 100% no-repeat, repeating-linear-gradient(to bottom, #000 0 var(--dash), transparent var(--dash) var(--period)) top right / var(--thickness) 100% no-repeat; print-color-adjust: exact; -webkit-print-color-adjust: exact; pointer-events: none; }
  .receipt .stamp b { font-size: calc(46 * var(--u)); line-height: 1; letter-spacing: calc(5 * var(--u)); font-weight: 500; }
  .receipt .stamp span { font-size: calc(22 * var(--u)); line-height: 1; letter-spacing: calc(3 * var(--u)); font-weight: 500; }
  .receipt .totals-breakdown .line, .receipt .grand { position: relative; z-index: 1; }
  .receipt .totals-breakdown .line > span, .receipt .grand > span, .receipt td > span { position: relative; z-index: 1; background: #fff; }
  .receipt .footer { margin-top: calc(24 * var(--u)); display: flex; flex-direction: column; gap: var(--row-gap); }
  .receipt .footer p + p { margin: 0; }
  .receipt .verification { margin-top: 0; }
  .receipt .verification svg { max-width: 100%; height: auto; aspect-ratio: 1; }
  /* Labels and amounts stay whole; the other side of the line is the one that wraps. */
  .receipt .order-details .line span:first-child, .receipt .totals .line span:last-child { flex: none; }
  .receipt .tax-number { display: inline-block; max-width: 100%; margin-right: calc(10 * var(--u)); }
  .receipt .status { margin-top: var(--divider-gap); padding: calc(8 * var(--u)); border: calc(3 * var(--u)) solid #000; font-size: calc(26 * var(--u)); font-weight: 700; text-align: center; }
`;

const PROFESSIONAL = `
  .receipt { --divider-gap: calc(19 * var(--u)); --row-gap: calc(16 * var(--u)); padding-block: calc(26 * var(--u)); }
  .receipt .head { align-items: stretch; gap: calc(15 * var(--u)); }
  .receipt .name { font-size: calc(34 * var(--u)); }
  .receipt .rule { border-top-style: solid; }
  .receipt .line, .receipt td { line-height: 1.32; }
  .receipt tbody tr + tr td { border-top: 1px dotted #777; }
  .receipt tbody td { padding-bottom: var(--row-gap); }
  .receipt .grand { border-top: 3px double black; font-size: calc(32 * var(--u)); }
  .receipt .stamp { position: relative; inset: auto; align-self: center; transform: none; width: auto; padding: 1mm 3mm; opacity: 1; }
  .receipt .stamp b { font-size: calc(28 * var(--u)); }
  .receipt .footer { padding-top: var(--divider-gap); border-top: 1px solid black; }
`;

export interface ReceiptHeader {
  layout?: ReceiptLayout;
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
  const professional = kind === 'receipt' && (override?.layout ?? getReceiptLayout()) === 'professional';
  const workplace = useAuthStore.getState().me?.workplace;
  const settings = workplace?.settings;
  const branch = workplace?.branch;
  const receipt = settings?.receipt ?? {};
  const isReceipt = kind === 'receipt';
  const where = [ORDER_TYPE_LABELS[order.type], order.tableName && `Table ${order.tableName}`].filter(Boolean).join(' · ');
  const address = order.type === 'delivery' ? [order.area, order.address].filter(Boolean).join(', ') : '';
  const join = (parts: (string | undefined)[], separator: string) => parts.filter(Boolean).join(separator);

  // What the override leaves out comes from the signed-in restaurant and branch.
  const receiptHeader: ReceiptHeader = {
    restaurant: workplace?.restaurant.name,
    logo: workplace?.restaurant.logo,
    branch: branch ? join([branch.name, branch.address, branch.area, branch.city], ', ') : undefined,
    phone: branch?.phone,
    ntn: receipt.ntn,
    strn: receipt.strn,
    footer: receipt.footer,
    showVerificationQr: receipt.showVerificationQr === true,
    ...override,
  };
  const header = isReceipt
    ? [
        receiptHeader.logo && `<div class="logo-slot"><img class="logo" src="${escape(receiptHeader.logo.startsWith('/uploads/') ? 'https://restora.live' + receiptHeader.logo : receiptHeader.logo)}" alt=""></div>`,
        '<div class="head-details">',
        `<p class="name">${typed(receiptHeader.restaurant ?? '')}</p>`,
        receiptHeader.branch && `<p class="small">${typed(receiptHeader.branch)}</p>`,
        receiptHeader.phone && `<p class="small">${escape(receiptHeader.phone)}</p>`,
        (receiptHeader.ntn || receiptHeader.strn) && `<p class="small">${[receiptHeader.ntn && `NTN ${receiptHeader.ntn}`, receiptHeader.strn && `STRN ${receiptHeader.strn}`].filter((part): part is string => Boolean(part)).map((part) => `<span class="tax-number">${escape(part)}</span>`).join(' ')}</p>`,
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
    .map(([label, value]) => line(label ?? '', typed(value ?? '')))
    .join('');

  const rows = order.items
    .map((item) => {
      const extra = [lineDetails(item) && `<small>${typed(lineDetails(item))}</small>`, item.note && `<small class="note">“${typed(item.note)}”</small>`].filter(Boolean).join('');
      return isReceipt
        ? `<tr><td><span>${typed(item.name)}</span>${extra}</td><td class="num"><span>${item.qty}</span></td><td class="num"><span>${amount.format(item.price)}</span></td><td class="num"><span>${amount.format(item.price * item.qty)}</span></td></tr>`
        : `<tr><td class="qty">${item.qty}×</td><td>${typed(item.name)}${extra}</td></tr>`;
    })
    .join('');
  const columns = isReceipt ? '<th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>' : '<th class="qty">Qty</th><th>Item</th>';

  const stamp = order.paymentStatus === 'paid' && !order.paymentPendingSync && !order.pendingSync && order.status !== 'cancelled' && !order.cancellation ? `<div class="stamp" aria-hidden="true"><b>PAID</b>${order.paymentMethod ? `<span>${escape((order.paymentMethod === 'bank' ? 'Bank' : PAYMENT_LABELS[order.paymentMethod]).toUpperCase())}</span>` : ''}</div>` : '';
  const receiptStatus = order.status === 'cancelled' || order.cancellation ? 'CANCELLED' : order.paymentPendingSync ? 'PAYMENT AWAITING SYNC' : order.pendingSync && order.paymentStatus === 'paid' ? 'ORDER AWAITING SYNC' : order.paymentStatus === 'khata' ? 'ON ACCOUNT (KHATA)' : '';
  const printed = new Date().toISOString();
  const totals = isReceipt
    ? `<hr class="rule">
      <div class="totals">
        <div class="totals-breakdown">
        ${stamp}
        ${line('Subtotal', formatRs(order.subtotal))}
        ${order.discount ? line('Discount', `− ${formatRs(order.discount)}`) : ''}
        ${order.paymentMethod ? line(`Tax (${order.taxRate}%)`, formatRs(order.tax)) : line('Tax', 'Added when paid')}
        ${order.deliveryFee ? line('Delivery', formatRs(order.deliveryFee)) : ''}
        ${order.serviceCharge ? line(order.serviceChargeType === 'percentage' ? `Service charge (${order.serviceChargeValue}%)` : 'Service charge', formatRs(order.serviceCharge)) : ''}
        </div>
        ${line('Total', formatRs(order.total), 'grand')}
        ${receiptStatus ? `<p class="status">${receiptStatus}</p>` : ''}
      </div>
      <div class="footer center">
        <p>${typed(receiptHeader.footer || 'Thank you! Please come again.')}</p>
        <p class="small">${escape(join([order.takenBy && `Served by ${order.takenBy}`, `Printed ${formatTime(printed)}`], ' · '))}</p>
        ${receiptHeader.showVerificationQr === true ? invoiceVerification(order) : ''}
      </div>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Order #${escape(String(order.dailyToken))}</title><style>${STYLES}${professional ? PROFESSIONAL : ''}${width === 32 ? 'body, .receipt-sheet { width: 48mm; font-size: 12px; } .num { padding-left: 1mm; } .receipt { --u: calc(48mm / 440); font-size: calc(23 * var(--u)); } .receipt col:nth-child(1) { width: 36%; } .receipt col:nth-child(3) { width: 24%; } .receipt col:nth-child(4) { width: 29%; } .receipt th { font-size: calc(17 * var(--u)); }' : ''} td:first-child { overflow-wrap: anywhere; } .line span:last-child { overflow-wrap: anywhere; min-width: 0; }</style></head>
    <body class="${kind}">
      <div class="head center">${header.filter(Boolean).join('')}</div>
      <hr class="rule">
      ${isReceipt ? '<div class="order-details">' : ''}
      <div class="token"><b>#${escape(String(order.dailyToken))}</b><span>${escape(where)}</span></div>
      ${details}
      ${isReceipt ? '</div>' : ''}
      <hr class="rule">
      <table>${isReceipt ? '<colgroup><col><col><col><col></colgroup>' : ''}<thead><tr>${columns}</tr></thead><tbody>${rows}</tbody></table>
      ${totals}
    </body></html>`;
}

export default function printOrder(order: Order, kind: 'kitchen' | 'receipt') {
  const paper = getBrowserPaperWidth();
  printDocument(buildPrintHtml(order, kind, paper === '58' ? 32 : 48), paper);
}

/** Match the Windows roll feed in driver_print.rs, rounded up to tenths of a millimetre. */
export function rollHeightMm(cssHeight: number) {
  return Math.ceil((cssHeight * 25.4 / 96 + 2) * 10) / 10;
}

export function printDocument(html: string, paper: '58' | '80') {
  // A hidden frame rather than a new window: no pop-up blocker, and it works in the installed app.
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${paper}mm;height:1px;border:0;visibility:hidden`;
  frame.srcdoc = html;
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc || !frame.contentWindow) { frame.remove(); return; }
    void doc.fonts.ready.then(() => {
      const heightMm = rollHeightMm(doc.body.getBoundingClientRect().height);
      const page = doc.createElement('style');
      page.textContent = `@page { size: ${paper}mm ${heightMm}mm; margin: 0; }`;
      doc.head.appendChild(page);
      frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
      frame.contentWindow?.print();
    }).catch(() => frame.remove());
  }, { once: true });
  document.body.appendChild(frame);
}

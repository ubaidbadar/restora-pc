import styles from './invoice/invoice';
import jakarta from './invoice/plus-jakarta-sans.woff2?inline';
import jetbrains from './invoice/jetbrains-mono.woff2?inline';
import { getBrowserPaperWidth, getReceiptLayout, type ReceiptLayout } from './browser_paper_width';
import { calibratedReceiptHtml, loadBrowserCalibration } from './receipt_calibration';
import ORDER_TYPE_LABELS from '../constants/order_type_labels';
import paymentBreakdown from './payment_breakdown';
import PAYMENT_LABELS from '../constants/payment_labels';
import useAuthStore from '../store/auth_store';
import type Order from '../types/order';
import formatDate from './format_date';
import formatRs from './format_rs';
import formatTime from './format_time';
import lineDetails from './line_details';
import toast from './toast';
import invoiceVerification from './invoice_verification';
import { buildKitchenPrintHtml } from './kitchen_print';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Text people typed (names, address, closing line), which may be Urdu: its direction is its own, the layout's stays. */
const typed = (text: string) => `<bdi>${escape(text)}</bdi>`;

/** Amounts in the item table go without "Rs", so the columns stay narrow; the totals below carry it. */
const amount = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });


// Imported as text so neither Tailwind nor any app stylesheet enters the document.
const invoiceStyles = `
  @font-face { font-family: "Plus Jakarta Sans"; font-weight: 200 800; src: url("${jakarta}") format("woff2"); }
  @font-face { font-family: "JetBrains Mono"; font-weight: 100 800; src: url("${jetbrains}") format("woff2"); }
  ${styles}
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
  if (kind === 'kitchen') return buildKitchenPrintHtml(order, width, settings?.kitchen?.layout ?? 'standard');
  const branch = workplace?.branch;
  const receipt = settings?.receipt ?? {};
  const isReceipt = kind === 'receipt';
  const where = [ORDER_TYPE_LABELS[order.type], order.tableName && 'Table ' + order.tableName].filter(Boolean).join(' · ');
  const address = order.type === 'delivery' ? [order.area, order.address].filter(Boolean).join(', ') : '';
  const join = (parts: (string | undefined)[], separator: string) => parts.filter(Boolean).join(separator);
  const branchAddress = [branch?.address, branch?.area, branch?.city].filter(Boolean).join(', ');
  const branchLabel = branch ? join([branch.name, branchAddress], ' · ') : undefined;

  // What the override leaves out comes from the signed-in restaurant and branch.
  const receiptHeader: ReceiptHeader = {
    restaurant: workplace?.restaurant.name,
    logo: workplace?.restaurant.logo,
    branch: branchLabel,
    phone: branch?.phone,
    ntn: receipt.ntn,
    strn: receipt.strn,
    footer: receipt.footer,
    showVerificationQr: receipt.showVerificationQr === true,
    ...override,
  };
  const taxDetails = [
    receiptHeader.ntn && '<span class="tax-number">NTN: ' + escape(receiptHeader.ntn) + '</span>',
    receiptHeader.strn && '<span class="tax-number">STRN: ' + escape(receiptHeader.strn) + '</span>',
  ].filter(Boolean).join(' · ');
  const date = formatDate(order.createdAt);
  const time = formatTime(order.createdAt);
  const detailEntries: [string, string][] = [];
  if (order.customer) detailEntries.push(['Customer', order.customer.name]);
  if (isReceipt && order.customer?.phone) detailEntries.push(['Phone', order.customer.phone]);
  if (address) detailEntries.push(['Address', address]);
  if (order.rider) detailEntries.push(['Rider', order.rider]);

  const servedBy = order.takenBy?.trim();
  if (isReceipt && servedBy) detailEntries.push(['Served by', servedBy]);

  const token = '#' + escape(String(order.dailyToken));
  const rows = order.items.map(item => {
    const description = lineDetails(item);
    const name = typed(item.name)
      + (description ? '<small>' + typed(description) + '</small>' : '')
      + (item.note ? '<small class="note">“' + typed(item.note) + '”</small>' : '');
    return `<tr>
      <td class="item-name">${name}</td>
      <td class="item-qty mono">${escape(String(item.qty))}</td>
      <td class="item-rate mono">${amount.format(item.price)}</td>
      <td class="item-amount mono">${amount.format(item.price * item.qty)}</td>
    </tr>`;
  }).join('');

  const documentHtml = (classes: string, css: string, content: string) =>
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Order ${token}</title><style>${css}</style></head><body class="${classes}">${content}</body></html>`;

  const { logo, restaurant, phone, footer, showVerificationQr } = receiptHeader;
  const source = logo?.startsWith('/uploads/') ? 'https://restora.live' + logo : logo;
  const header = `<header class="header">
    ${source ? `<div class="brand-mark"><img class="logo" src="${escape(source)}" alt=""></div>` : ''}
    <div class="brand-info">
      <h1 class="brand-name">${typed(restaurant ?? '')}</h1>
      ${receiptHeader.branch ? `<p class="brand-address">${typed(receiptHeader.branch)}</p>` : ''}
      ${phone ? `<p class="brand-address">${escape(phone)}</p>` : ''}
      ${taxDetails ? `<p class="brand-tax-ids mono">${taxDetails}</p>` : ''}
    </div>
  </header>`;
  const meta = (label: string, value: string, right = false, mono = true) =>
    `<div class="meta-item${right ? ' meta-item--right' : ''}"><span class="meta-label">${label}</span><span class="meta-value${mono ? ' mono' : ''}">${value}</span></div>`;
  const pair = (label: string, value: string) =>
    `<div class="meta-row"><span class="meta-secondary">${label}</span><span class="meta-primary mono">${value}</span></div>`;
  const metadata = professional
    ? meta('INVOICE', token) + meta('DATE', date, true) + meta('ORDER', typed(where), false, false) + meta('TIME', time.toUpperCase(), true)
    : `<div class="meta-row"><span class="meta-primary mono">${token}</span><span class="meta-secondary">${typed(where)}</span></div>` + pair('Date', date + ' · ' + time.toUpperCase());
  const details = detailEntries.map(([label, value], index) =>
    professional ? meta(label, typed(value), index % 2 === 1, false) : pair(label, typed(value))).join('');

  const stamp = order.paymentStatus === 'paid' && !order.paymentPendingSync && !order.pendingSync && order.status !== 'cancelled' && !order.cancellation
    ? '<div class="paid-stamp-overlay" aria-hidden="true"><span class="paid-stamp-title">PAID</span>' + (order.paymentMethod ? '<span class="paid-stamp-method">' + escape((order.payments?.length ? 'Split' : order.paymentMethod === 'bank' ? 'Bank' : PAYMENT_LABELS[order.paymentMethod]).toUpperCase()) + '</span>' : '') + '</div>'
    : '';
  const receiptStatus = order.status === 'cancelled' || order.cancellation ? 'CANCELLED'
    : order.paymentPendingSync ? 'PAYMENT AWAITING SYNC'
    : order.pendingSync && order.paymentStatus === 'paid' ? 'ORDER AWAITING SYNC'
    : order.paymentStatus === 'khata' ? order.payments?.length ? 'PART PAID' : 'ON ACCOUNT (KHATA)' : '';
  const summary = (label: string, value: string) =>
    `<div class="summary-row"><span class="summary-label">${label}</span><span class="summary-value mono">${value}</span></div>`;
  const totalsRows = [
    summary('Subtotal', formatRs(order.subtotal)),
    order.discount ? summary('Discount', '− ' + formatRs(order.discount)) : '',
    order.paymentMethod ? summary('Tax (' + escape(String(order.taxRate)) + '%)', formatRs(order.tax)) : summary('Tax', 'Added when paid'),
    order.deliveryFee ? summary('Delivery', formatRs(order.deliveryFee)) : '',
    order.serviceCharge ? summary(order.serviceChargeType === 'percentage' ? 'Service charge (' + escape(String(order.serviceChargeValue)) + '%)' : 'Service charge', formatRs(order.serviceCharge)) : '',
  ].filter(Boolean).join('');
  const printedTime = formatTime(new Date().toISOString()).toUpperCase();
  const printMeta = professional
    ? `<div class="print-meta"><span class="mono">Printed ${printedTime}</span><span>Powered by Restora</span></div>`
    : `<div class="print-meta mono">${printedTime} · Restora</div>`;
  const layout = professional ? 'professional' : 'light';
  return documentHtml(layout + (width === 32 ? ' narrow' : ''), invoiceStyles, `
    <article class="receipt" aria-label="Invoice">
      ${header}
      <section class="meta-section" aria-label="Order details">${metadata}${details}</section>
      <section class="items-section" aria-label="Line items">
        <table class="items-table">
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
      <section class="totals-section" aria-label="Payment summary">
        ${totalsRows}
        <div class="total-row"><span class="total-label">TOTAL</span><span class="total-value mono">${formatRs(order.total)}</span></div>
        ${order.status !== 'cancelled' ? paymentBreakdown(order.payments).map(part => summary(escape(part.label), part.value)).join('') : ''}
        ${stamp}${receiptStatus ? `<p class="status">${receiptStatus}</p>` : ''}
      </section>
      ${showVerificationQr === true ? invoiceVerification(order) : ''}
      <footer class="footer">
        <p class="thank-you">${typed(footer || 'Thank you! Please come again.')}</p>
        ${printMeta}
      </footer>
    </article>`);
}

export default function printOrder(order: Order, kind: 'kitchen' | 'receipt') {
  const paper = getBrowserPaperWidth();
  printDocument(buildPrintHtml(order, kind, paper === '58' ? 32 : 48), paper);
}

/** Margins are already in the measured body. Round up to DEVMODE tenths of a millimetre. */
export function rollHeightMm(cssHeight: number) {
  return Math.ceil(cssHeight * 254 / 96) / 10;
}

/** Match the square Light logo to the details, with a cap to leave room for text. */
export function fitReceiptLogo(doc: Document) {
  const logo = doc.querySelector<HTMLElement>('.light .brand-mark');
  const details = doc.querySelector('.light .brand-info');
  if (!logo || !details) return;

  logo.style.removeProperty('--logo-size');
  // A wider logo can wrap more text, so measure again whenever the square grows.
  let size = 32;
  while (size < 56) {
    const nextSize = Math.min(56, Math.ceil(details.getBoundingClientRect().height));
    if (nextSize <= size) break;
    logo.style.setProperty('--logo-size', nextSize + 'px');
    size = nextSize;
  }
}

// Trigger layout before reading fonts.ready, including on a cold offline start.
export async function receiptReady(doc: Document) {
  doc.body.getBoundingClientRect();
  await Promise.all([
    doc.fonts?.ready,
    ...Array.from(doc.images, image => image.decode().catch(() => image.closest('.brand-mark')?.remove())),
  ]);
  fitReceiptLogo(doc);
}

/** The same measured HTML page is used for browser and native printing. */
export function mountPrintFrame(html: string, paper: '58' | '80') {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${paper}mm;height:1px;border:0;max-width:none;pointer-events:none`;
  const ready = new Promise<{ doc: Document; heightMm: number; pageHeightMm: number }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Receipt layout timed out')), 12000);
    frame.addEventListener('load', () => {
      const doc = frame.contentDocument;
      if (!doc || !frame.contentWindow) {
        clearTimeout(timeout);
        reject(new Error('Receipt layout unavailable'));
        return;
      }
      // The narrow measurement viewport must not reserve space for a scrollbar.
      const viewport = doc.createElement('style');
      viewport.id = 'restora-print-viewport';
      doc.getElementById(viewport.id)?.remove();
      viewport.textContent = 'html { scrollbar-width:none; }';
      doc.head.appendChild(viewport);
      void receiptReady(doc).then(() => {
        const body = doc.body;
        const bounds = body.getBoundingClientRect();
        // Include vertical overflow, but do not add space for integer scrollHeight rounding.
        if (body.scrollHeight > Math.ceil(bounds.height)) body.style.minHeight = body.scrollHeight + 'px';
        const measured = body.getBoundingClientRect();
        if (measured.height <= 0 || measured.height > 10000 || body.scrollWidth > Math.ceil(measured.width) + 1) throw new Error('Receipt does not fit the selected paper');
        const heightMm = rollHeightMm(measured.height);
        // CSS pagination rounds differently from screen layout. Reserve 0.5 mm
        // for that boundary only; native thermal artwork uses heightMm unchanged.
        const pageHeightMm = rollHeightMm(measured.height + 0.5 * 96 / 25.4);
        frame.style.height = pageHeightMm + 'mm';
        const page = doc.createElement('style');
        page.id = 'restora-print-page';
        doc.getElementById(page.id)?.remove();
        page.textContent = '@page { size: ' + paper + 'mm ' + pageHeightMm + 'mm; margin: 0; }'
          + '@media print { html { width:' + paper + 'mm; margin:0; } body { margin:0; } }';
        doc.head.appendChild(page);
        resolve({ doc, heightMm, pageHeightMm });
      }).catch(reject).finally(() => clearTimeout(timeout));
    }, { once: true });
  });
  frame.srcdoc = html;
  document.body.appendChild(frame);
  return { frame, ready };
}

export function printDocument(html: string, paper: '58' | '80') {
  const { frame, ready } = mountPrintFrame(calibratedReceiptHtml(html, loadBrowserCalibration(paper)), paper);
  void ready.then(() => {
    frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
    frame.contentWindow?.print();
  }).catch(error => {
    frame.remove();
    toast.error(error instanceof Error ? error.message : 'Could not prepare the print document.');
  });
}

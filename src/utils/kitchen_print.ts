import jakarta from './invoice/plus-jakarta-sans.woff2?inline';
import jetbrains from './invoice/jetbrains-mono.woff2?inline';
import type { KitchenLayout } from '@shared/restaurant_settings';
import ORDER_TYPE_LABELS from '../constants/order_type_labels';
import type Order from '../types/order';
import type OrderItem from '../types/order_item';
import formatDate from './format_date';
import formatTime from './format_time';

type TicketEvent = 'new' | 'updated' | 'cancelled' | 'reprint';
type ItemState = 'new' | 'cancel' | 'sent' | 'plain';
interface KitchenRow {
  item: OrderItem;
  state: 'add' | 'modify' | 'cancel' | 'sent' | 'plain';
  previousQty?: number;
}

const escape = (value: string) => value.replace(/[&<>"']/g, char => '&#' + char.charCodeAt(0) + ';');
const typed = (value: string) => '<bdi>' + escape(value) + '</bdi>';
const itemState = (item: OrderItem): ItemState => {
  const prefix = item.name.match(/^(CANCEL|NEW|ALREADY SENT)\s+/i)?.[1]?.toUpperCase();
  return prefix === 'CANCEL' ? 'cancel' : prefix === 'NEW' ? 'new' : prefix === 'ALREADY SENT' ? 'sent' : 'plain';
};
const itemName = (item: OrderItem) => item.name.replace(/^(?:CANCEL|NEW|ALREADY SENT)\s+/i, '');
const lineKey = (item: OrderItem) => [
  item.itemId,
  item.sizeId ?? '',
  [...(item.addonIds ?? [])].sort().join(','),
  item.note ?? '',
].join('|');

function ticketEvent(order: Order): TicketEvent {
  const suffix = String(order.dailyToken).match(/\s+(CHANGED|UPDATED|CANCELLED|REPRINT)$/i)?.[1]?.toUpperCase();
  if (order.status === 'cancelled' || order.cancellation || suffix === 'CANCELLED') return 'cancelled';
  if (suffix === 'CHANGED' || suffix === 'UPDATED') return 'updated';
  if (suffix === 'REPRINT') return 'reprint';
  return 'new';
}

function baseToken(order: Order) {
  const value = String(order.dailyToken).replace(/\s+(?:CHANGED|UPDATED|CANCELLED|REPRINT)$/i, '');
  return value.startsWith('#') ? value : '#' + value;
}

function updatedRows(items: OrderItem[]): KitchenRow[] {
  const cancelled = items.filter(item => itemState(item) === 'cancel');
  const added = items.filter(item => itemState(item) === 'new');
  const sent = items.filter(item => itemState(item) === 'sent' || itemState(item) === 'plain');
  const pairedOld = new Set<OrderItem>();
  const pairedNew = new Set<OrderItem>();
  const modified: KitchenRow[] = [];

  for (const oldItem of cancelled) {
    const nextItem = added.find(item => !pairedNew.has(item) && lineKey(item) === lineKey(oldItem));
    if (!nextItem) continue;
    pairedOld.add(oldItem);
    pairedNew.add(nextItem);
    modified.push({ item: nextItem, state: 'modify', previousQty: oldItem.qty });
  }

  return [
    ...added.filter(item => !pairedNew.has(item)).map(item => ({ item, state: 'add' as const })),
    ...modified,
    ...cancelled.filter(item => !pairedOld.has(item)).map(item => ({ item, state: 'cancel' as const })),
    ...sent.map(item => ({ item, state: 'sent' as const })),
  ];
}

function ordinaryRows(items: OrderItem[], cancelled: boolean): KitchenRow[] {
  return items.map(item => ({ item, state: cancelled ? 'cancel' : 'plain' }));
}

function rowHtml(row: KitchenRow, event: TicketEvent) {
  const { item, state } = row;
  const isVoid = event === 'cancelled' || state === 'cancel';
  const classes = [
    isVoid ? 'is-void' : '',
    state === 'sent' ? 'is-unchanged' : '',
  ].filter(Boolean).join(' ');
  const quantity = state === 'add' ? '+' + item.qty + '×' : item.qty + '×';
  const badge = state === 'add'
    ? '<span class="diff-tag diff-tag--add">Add</span>'
    : state === 'modify'
      ? '<span class="diff-tag diff-tag--mod mono">' + row.previousQty + '→' + item.qty + '</span>'
      : state === 'cancel' && event !== 'cancelled'
        ? '<span class="diff-tag diff-tag--void">Cancel</span>'
        : '';
  const name = itemName(item) + (item.sizeName ? ' (' + item.sizeName + ')' : '');
  const details = [
    item.includes?.map(part => (part.qty > 1 ? part.qty + '× ' : '') + part.name + (part.sizeName ? ' (' + part.sizeName + ')' : '')).join(', '),
    item.addons?.map(addon => addon.name).join(', '),
  ].filter(Boolean).join(' · ');
  const note = item.note?.trim();
  const itemHeading = badge
    ? '<div class="item-head"><span class="item-name">' + typed(name) + '</span>' + badge + '</div>'
    : '<div class="item-name">' + typed(name) + '</div>';
  return '<tr class="' + classes + '">' +
    '<td class="item-qty mono">' + quantity + '</td>' +
    '<td>' + itemHeading +
    (details ? '<div class="item-mod">' + typed(details) + '</div>' : '') +
    (note ? '<div class="item-note">“' + typed(note) + '”</div>' : '') +
    (state === 'sent' ? '<div class="item-mod">Already sent</div>' : '') +
    '</td></tr>';
}

function humanize(value: string) {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
}

function details(order: Order, event: TicketEvent): [string, string][] {
  const entries: [string, string][] = [];
  if (order.customer?.name) entries.push(['Customer', order.customer.name]);
  if (event === 'cancelled' && order.cancellation?.byName) entries.push(['Cancelled by', order.cancellation.byName]);
  if (event === 'cancelled') {
    const reason = [
      order.cancellation?.reason ? humanize(order.cancellation.reason) : '',
      order.cancellation?.note ?? '',
    ].filter(Boolean).join(' · ');
    if (reason) entries.push(['Reason', reason]);
  }
  return entries;
}

function safeDate(value: string) {
  try {
    return formatDate(value) + ' · ' + formatTime(value).toUpperCase();
  } catch {
    return 'Unavailable';
  }
}

function footerText(items: OrderItem[], event: TicketEvent) {
  if (event === 'cancelled') return 'Order Cancelled';
  const rows = event === 'updated' ? updatedRows(items) : ordinaryRows(items, false);
  const count = rows.reduce((sum, row) => row.state === 'cancel' ? sum : sum + row.item.qty, 0);
  return count + (event === 'updated' ? ' Active Items' : ' Items');
}

/** One HTML renderer for browser preview, browser printing and the native Windows print engine. */
export function buildKitchenPrintHtml(order: Order, width: 32 | 48 = 48, layout: KitchenLayout = 'standard') {
  const event = ticketEvent(order);
  const paperMm = width === 32 ? 58 : 80;
  const token = typed(baseToken(order));
  const where = [ORDER_TYPE_LABELS[order.type], order.tableName && 'Table ' + order.tableName].filter(Boolean).join(' · ');
  const liteWhere = order.type === 'dine_in' ? (order.tableName ? 'Table ' + order.tableName : ORDER_TYPE_LABELS[order.type]) : ORDER_TYPE_LABELS[order.type];
  const dateValue = event === 'cancelled'
    ? order.cancellation?.at ?? order.updatedAt ?? order.createdAt
    : event === 'updated'
      ? order.updatedAt ?? order.createdAt
      : event === 'reprint'
        ? new Date().toISOString()
        : order.createdAt;
  const dateLabel = event === 'cancelled' ? 'Cancelled' : event === 'updated' ? 'Updated' : event === 'reprint' ? 'Reprinted' : 'Date';
  const dateTime = safeDate(dateValue);
  const detailLines = details(order, event).map(([label, value]) =>
    '<div class="meta-line"><span>' + escape(label) + '</span><span class="meta-value">' + typed(value) + '</span></div>'
  ).join('');
  const rows = event === 'updated'
    ? updatedRows(order.items).map(row => rowHtml(row, event)).join('')
    : ordinaryRows(order.items, event === 'cancelled').map(row => rowHtml(row, event)).join('');
  const status = event === 'new' ? 'New Order' : event === 'updated' ? 'Updated' : event === 'cancelled' ? 'Cancelled' : 'Reprint';
  const statusClass = 'status-pill--' + event;
  const cancelBanner = event === 'cancelled' ? '<div class="cancel-banner">Cancelled · Do Not Cook</div>' : '';
  const footer = footerText(order.items, event);
  const standard = layout !== 'lite';
  const header = standard
    ? '<header class="header"><h1 class="kot-title">Kitchen</h1><span class="status-pill ' + statusClass + '">' + status + '</span></header>' +
      '<section class="meta-section"><div class="ticket-row"><span class="ticket-number mono">' + token + '</span><span class="order-badge">' + typed(where) + '</span></div>' +
      '<div class="meta-line"><span>' + dateLabel + '</span><span class="meta-value mono">' + dateTime + '</span></div>' + detailLines + '</section>'
    : '<header class="header"><div class="header-top"><h1 class="order-number mono">' + token + '</h1><span class="status-pill ' + statusClass + '">' + status + '</span></div>' +
      '<div class="header-meta"><span>' + typed(liteWhere) + '</span><span class="header-datetime mono">' + dateTime + '</span></div></header>';

  const css = [
    '@font-face{font-family:"Plus Jakarta Sans";font-weight:200 800;src:url("' + jakarta + '") format("woff2")}',
    '@font-face{font-family:"JetBrains Mono";font-weight:100 800;src:url("' + jetbrains + '") format("woff2")}',
    '@page{size:' + paperMm + 'mm auto;margin:0}',
    '*{box-sizing:border-box;margin:0;padding:0}',
    'html,body{width:' + paperMm + 'mm;margin:0;background:#fff;color:#111;font-family:"Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-weight:500;-webkit-font-smoothing:antialiased;text-size-adjust:100%;overflow-wrap:anywhere}',
    'body{font-size:12px;line-height:1.35}',
    '.kot{width:100%;max-width:' + paperMm + 'mm;margin:0 auto;padding:' + (standard ? '3.5mm' : '3mm') + ';background:#fff;color:#111}',
    '.mono{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}',
    '.header{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:10px;border-bottom:1.5px solid #111}',
    '.kot-title{font-size:13px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}',
    '.status-pill{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;padding:4px;border:1.5px solid #111;border-radius:3px;font-size:9px;font-weight:800;line-height:1;letter-spacing:.04em;text-transform:uppercase;color:#111}',
    '.status-pill--updated{background:#111;color:#fff}',
    '.status-pill--cancelled{border-style:dashed}',
    '.cancel-banner{margin-bottom:10px;padding:6px 10px;background:#111;color:#fff;text-align:center;border-radius:3px;font-size:10.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.meta-section{padding:10px 0;border-bottom:1px dashed #999}',
    '.ticket-row{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}',
    '.ticket-number{font-size:22px;font-weight:800;line-height:1;letter-spacing:-.02em}',
    '.order-badge{font-size:12px;font-weight:800;line-height:1.1;text-align:right}',
    '.meta-line{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:10px;line-height:1.35;color:#333}',
    '.meta-value{font-weight:600;color:#111;text-align:right;overflow-wrap:anywhere}',
    '.items-section{padding-top:10px}',
    '.items-table{width:100%;border-collapse:collapse;table-layout:fixed}',
    '.items-table thead th{padding:0 0 10px;border-bottom:1.5px solid #111;font-size:8.5px;font-weight:700;line-height:1;letter-spacing:.08em;text-transform:uppercase;color:#333;text-align:left}',
    '.items-table thead th:first-child{width:44px}',
    '.items-table tbody td{padding:10px 0;vertical-align:top;border-bottom:1px solid #eaeaea;color:#111}',
    '.items-table tbody tr:last-child td{border-bottom:1px dashed #999;padding-bottom:10px}',
    '.item-qty{padding-right:6px;font-size:13px;font-weight:800;line-height:1.2}',
    '.item-head{display:flex;justify-content:space-between;align-items:center;gap:6px}',
    '.item-name{min-width:0;font-size:12.5px;font-weight:700;line-height:1.2}',
    '.item-mod,.item-note{margin-top:2px;font-size:10px;font-weight:600;line-height:1.25;color:#444}',
    '.item-note{font-style:italic}',
    '.diff-tag{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;padding:3px;border:1.5px solid #111;border-radius:3px;font-size:8px;font-weight:800;line-height:1;letter-spacing:.03em;text-transform:uppercase}',
    '.diff-tag--add{background:#111;color:#fff;border-color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.diff-tag--mod{background:#fff;color:#111}',
    '.diff-tag--void{background:#fff;border-style:dashed;border-color:#666;color:#555}',
    '.is-void .item-qty,.is-void .item-name,.is-void .item-mod,.is-void .item-note{text-decoration:line-through;color:#666}',
    '.is-unchanged .item-qty,.is-unchanged .item-name,.is-unchanged .item-mod{color:#555}',
    '.footer{padding-top:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:9px;font-weight:600;line-height:1.15;color:#444}',
    '.lite .kot{padding:3mm}',
    '.lite .header{display:block;padding-bottom:8px}',
    '.lite .header-top{display:flex;justify-content:space-between;align-items:center;gap:8px}',
    '.lite .order-number{font-size:20px;font-weight:800;line-height:1;letter-spacing:-.02em}',
    '.lite .header-meta{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-top:6px;font-size:10px;font-weight:700;line-height:1.2}',
    '.lite .header-datetime{font-size:9.5px;font-weight:600;color:#333;text-align:right}',
    '.lite .meta-line{margin-top:3px;font-size:9px}',
    '.lite .items-section{padding-top:8px}',
    '.lite .items-table thead th{padding-bottom:8px;font-size:8px}',
    '.lite .items-table thead th:first-child{width:40px}',
    '.lite .items-table tbody td{padding:8px 0;vertical-align:middle}',
    '.lite .items-table tbody tr:last-child td{padding-bottom:8px}',
    '.lite .item-qty{font-size:12.5px}',
    '.lite .item-name{font-size:12px}',
    '.lite .item-mod,.lite .item-note{font-size:9px}',
    '.lite .footer{padding-top:8px;font-size:8.5px}',
    '.paper-58 .ticket-number{font-size:20px}',
    '.paper-58 .order-badge{font-size:10px}',
    '.paper-58 .items-table thead th:first-child{width:36px}',
    '.paper-58 .item-name{font-size:11.5px}',
    '.paper-58 .item-qty{font-size:12px}',
    '.paper-58 .diff-tag{font-size:7px;padding:2px}',
    '.paper-58 .meta-line{font-size:9px}',
    '.paper-58.lite .items-table thead th:first-child{width:34px}',
    '.cancelled .ticket-number,.cancelled .order-number{text-decoration:line-through}',
    '@media print{html,body{width:' + paperMm + 'mm}.kot{max-width:' + paperMm + 'mm}.cancel-banner,.status-pill--updated,.diff-tag--add{-webkit-print-color-adjust:exact;print-color-adjust:exact}tr{break-inside:avoid}}',
  ].join('\n');

  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kitchen ticket ' +
    escape(baseToken(order)) + '</title><style>' + css + '</style></head><body class="' + (standard ? 'standard' : 'lite') + ' ' + event + (width === 32 ? ' paper-58' : ' paper-80') + '">' +
    '<article class="kot" aria-label="' + escape(status + ' kitchen order ticket ' + baseToken(order)) + '">' +
    cancelBanner + header +
    '<section class="items-section" aria-label="' + (event === 'cancelled' ? 'Cancelled items' : 'Items to prepare') + '">' +
    '<table class="items-table"><thead><tr><th scope="col">Qty</th><th scope="col">Item</th></tr></thead><tbody>' + rows + '</tbody></table></section>' +
    '<footer class="footer"><span class="mono">' + escape(footer) + '</span><span>Restora</span></footer></article></body></html>';
  return html;
}

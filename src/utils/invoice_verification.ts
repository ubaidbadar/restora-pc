import QRCode from 'qrcode';
import type Order from '../types/order';

/** A receipt carries the server-issued reference only after its local changes have synced. */
export default function invoiceVerification(order: Pick<Order, 'verificationCode' | 'pendingSync' | 'paymentPendingSync'>): string {
  if (order.pendingSync || order.paymentPendingSync) return '<p class="verification small">Not yet synced. Online verification is unavailable.</p>';
  const code = order.verificationCode;
  if (!code || !/^[A-Za-z0-9_-]{22}$/.test(code)) return '<p class="verification small">Online verification unavailable.</p>';
  const url = 'https://restora.live/v/' + code;
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  let path = '';
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    }
  }
  return '<div class="verification"><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Invoice verification QR code" viewBox="0 0 ' + (modules.size + 8) + ' ' + (modules.size + 8) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="' + path + '" fill="black"/></svg><div class="verification-copy"><p>Scan to verify this invoice</p><p class="small">restora.live/v/' + code + '</p></div></div>';
}

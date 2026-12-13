import api from '../config/api';
import type Order from '../types/order';
import printOnThisPc from './print_on_this_pc';
import printOrder from './print_order';
import toast from './toast';

/** Queues the slips at the backend, which hands them to the branch's agent (this PC, or another). False when it cannot: no printer set up, or no internet. */
const viaBackend = (order: Order, kind: 'kitchen' | 'receipt') =>
  order.pendingSync
    ? Promise.resolve(false)
    : api
        .post('/print-jobs', { orderId: order._id, kind })
        .then(({ data }) => Number(data?.queued) > 0)
        .catch(() => false);

/**
 * Prints an order's kitchen slip or receipt. On the branch's printers when a print agent is set up: through the backend
 * when there is internet, through the agent on this PC when there is not. Without an agent, in the browser's print dialog.
 */
export default async function printSlip(order: Order, kind: 'kitchen' | 'receipt') {
  if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true) {
    // Native Tauri printing is direct Winspool I/O. No server print job,
    // agent pairing, localhost service, or browser print dialog.
    const printedOrder = kind === 'kitchen' ? { ...order, dailyToken: String(order.dailyToken) + ' REPRINT' } : order;
    let failure = '';
    const sent = await printOnThisPc(printedOrder, kind, undefined, message => { failure = message; }).catch(error => {
      failure = error instanceof Error ? error.message : String(error);
      return false;
    });
    if (sent) {
      toast.info(kind === 'kitchen' ? 'Kitchen slip submitted to Windows. Check printer output.' : 'Receipt submitted to Windows. Check printer output.', { label: 'Print dialog', onClick: () => printOrder(printedOrder, kind) });
    } else {
      toast.error(failure ? 'Printing failed: ' + failure.slice(0, 300) : 'Could not submit the print job. Check your Windows printer. Check the paper before retrying.', { label: 'Print dialog', onClick: () => printOrder(order, kind) });
    }
    return;
  }
  if (await viaBackend(order, kind)) {
    toast.success(kind === 'kitchen' ? 'Kitchen slip sent to the printer' : 'Receipt sent to the printer');
    return;
  }
  const browserOrder = order.pendingSync ? order : kind === 'kitchen' ? { ...order, dailyToken: String(order.dailyToken) + ' REPRINT' } : order;
  printOrder(browserOrder, kind);
}

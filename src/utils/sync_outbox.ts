import type Order from '../types/order';
import api from '../config/api';
import getCache from '../store/get_cache';
import useOutboxStore from '../store/outbox_store';
import belongsToCurrentWorkplace from './belongs_to_current_workplace';
import getAxiosMessage from './get_axios_message';
import ownOrders from './own_orders';
import toast from './toast';

let running = false;

/** Puts the server's copy of an order on the board, in place of its offline copy (or its older copy). */
const putOrder = (cacheKey: string, offlineId: string, order: Order) =>
  getCache.update<Order[]>(cacheKey, (list) =>
    list?.some((item) => item._id === offlineId || item._id === order._id)
      ? list.map((item) => (item._id === offlineId || item._id === order._id ? order : item))
      : list
  );

/**
 * Sends the outbox, oldest change first, one at a time. Stops at the first change that cannot reach the server (still
 * offline, or signed out) and tries again later. Definitively refused changes remain for human review;
 * no queued order is silently thrown away. Safe to call often: a second call while one runs does nothing.
 */
export default async function syncOutbox() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const { items, savedIds } = useOutboxStore.getState();
      // Different restaurant/branch/account queues share the device; one must
      // never block or leak another's changes. Preserve FIFO within each scope.
      const item = items.find(belongsToCurrentWorkplace);
      if (!item) break;
      // A rejected change remains visible and editable. Never silently drop it.
      if (item.syncIssue) break;
      // Keep this response attached to the original workplace even if the user
      // switches restaurant/branch while the HTTP request is in flight.
      const orderCacheKey = getCache.keyOf('/orders');
      // A change to an order taken offline names it by its offline id until the server has saved it.
      const url = item.url.replace(/[^/]+/g, (part) => savedIds[part] ?? part);
      // Taken here before a reload: it comes back on the live stream and must not chime here.
      if (item.method === 'post' && item.url === '/orders') ownOrders.add(item.id);
      try {
        const { data } = await api.request<Order>({ method: item.method, url, data: item.body });
        const created = item.method === 'post' && item.url === '/orders';
        useOutboxStore.getState().done(item.id, created ? data._id : undefined);
        useOutboxStore.getState().setOnline(true);
        putOrder(orderCacheKey, item.id, data);
        if (created && belongsToCurrentWorkplace(item)) toast.success(`${item.label} is saved as order #${data.dailyToken}`);
      } catch (err) {
        const status = (err as { response?: { status: number } }).response?.status;
        if (!status) {
          useOutboxStore.getState().setOnline(false);
          break;
        }
        // Temporary backend failures, rate limits and authentication changes
        // do not mean the order is invalid. Preserve it for a later retry.
        if (status === 408 || status === 425 || status === 429 || status >= 500) {
          useOutboxStore.getState().setOnline(false);
          break;
        }
        if (status === 401 || status === 403) break;
        // Even a definitive validation error needs human review: do NOT lose
        // an order just because a dish was removed while this device was offline.
        const message = getAxiosMessage(err);
        useOutboxStore.getState().replace(item.id, { syncIssue: message });
        toast.error(`${item.label} needs review: ${message}`);
        break;
      }
    }
  } finally {
    running = false;
  }
}

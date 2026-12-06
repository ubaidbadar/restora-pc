import type Order from '../types/order';
import useOutboxStore from '../store/outbox_store';

interface QueueOrderChangeOptions {
  order: Pick<Order, '_id' | 'dailyToken'>;
  method: 'post' | 'patch';
  url: string;
  body: unknown;
  preview?: Partial<Order>;
}

/** Save an order mutation for this device to replay when its connection is available. */
export default function queueOrderChange({ order, method, url, body, preview }: QueueOrderChangeOptions) {
  useOutboxStore.getState().add({
    id: `${order._id}-${crypto.randomUUID()}`,
    method,
    url,
    body,
    ...(preview ? { preview } : {}),
    label: `Order #${order.dailyToken}`,
    createdAt: new Date().toISOString(),
  });
}

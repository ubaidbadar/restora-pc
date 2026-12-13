import { useRef, useState } from 'react';
import SplitPayment from './split_payment';
import { Banknote } from 'lucide-react';
import can from '@shared/can';
import api from '../../config/api';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type Order from '../../types/order';
import ModalOverlay from '../../ui/modal/modal';
import Button from '../../ui/button';
import Checkbox from '../../ui/checkbox';
import calcTotals from '../../utils/calc_totals';
import formatRs from '../../utils/format_rs';
import toast from '../../utils/toast';
import printSlip from '../../utils/print_slip';
import useRestaurantSettings from '../../hooks/useRestaurantSettings';
import useWorkplace from '../../hooks/useWorkplace';
import getAxiosMessage from '../../utils/get_axios_message';
import useOutboxStore from '../../store/outbox_store';
import syncOutbox from '../../utils/sync_outbox';
import queueOrderChange from '../../utils/queue_order_change';
import belongsToCurrentWorkplace from '../../utils/belongs_to_current_workplace';

interface PayOrderSheetProps {
  order: Order;
  onOrderUpdated?: (order: Order) => void;
  /** Classes for the Pay button, which sits beside the card's main action. */
  className?: string;
}

interface PaymentOptionsProps {
  order: Order;
  onOrderUpdated?: (order: Order) => void;
  close: () => void;
}

/** The payment choices and optional completion setting; unmounting the sheet resets that choice. */
function PaymentOptions({ order, onOrderUpdated, close }: PaymentOptionsProps) {
  const { taxByPaymentMethod } = useRestaurantSettings();
  const canComplete = can(useWorkplace(), 'orders:update') && order.status !== 'completed';
  const [split, setSplit] = useState(false);
  const [markComplete, setMarkComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const online = useOutboxStore((state) => state.online);
  const totalBy = (method: (typeof PAYMENT_METHODS)[number]) =>
    calcTotals(order.items, order.discount, taxByPaymentMethod[method] ?? 0, order.deliveryFee, order.type === 'dine_in' ? order.serviceChargeType : undefined, order.serviceChargeValue ?? 0).total;

  const queueCompletion = (sync = true) => {
    queueOrderChange({
      order,
      method: 'patch',
      url: `/orders/${order._id}`,
      body: { status: 'completed' },
    });
    if (sync) void syncOutbox();
  };

  const recordPayment = async (method: (typeof PAYMENT_METHODS)[number], paymentStatus: 'paid' | 'khata' = 'paid', payments?: Order['payments']) => {
    if (submittingRef.current || order.paymentStatus !== 'unpaid' || order.status === 'cancelled' || order.status === 'pending') return;
    submittingRef.current = true;
    setSubmitting(true);
    const body = { paymentRequestId: crypto.randomUUID(), ...(payments ? { paymentMethod: 'split', payments } : { paymentMethod: method }), ...(paymentStatus === 'khata' ? { paymentStatus } : {}) };
    const url = `/orders/${order._id}/payment`;
    const { items, savedIds, online: connected } = useOutboxStore.getState();
    const sameOrder = (id: string) => id === order._id || savedIds[id] === order._id || savedIds[order._id] === id;
    const scoped = items.filter(belongsToCurrentWorkplace);
    if (scoped.some((item) => item.url.endsWith('/payment') && sameOrder(item.url.split('/')[2] ?? ''))) {
      toast.info('Payment is already waiting to sync. Do not collect it again.');
      close();
      return;
    }
    const queuePayment = (retryNow: boolean) => {
      const taxRate = taxByPaymentMethod[method] ?? 0;
      const totals = calcTotals(order.items, order.discount, taxRate, order.deliveryFee, order.type === 'dine_in' ? order.serviceChargeType : undefined, order.serviceChargeValue ?? 0);
      queueOrderChange({ order, method: 'post', url, body, preview: { ...totals, taxRate, paymentMethod: method, paymentStatus, payments } });
      if (markComplete && canComplete) queueCompletion(false);
      close();
      toast.warning(`Payment for order #${order.dailyToken} saved on this device. It is awaiting server confirmation.`);
      if (retryNow) void syncOutbox();
    };
    if (!connected || order.pendingSync || scoped.some((item) => sameOrder(item.id) || sameOrder(item.url.split('/')[2] ?? ''))) {
      queuePayment(connected);
      return;
    }
    try {
      const { data: paid } = await api.post(url, body);
      let updated = paid;
      let completionWarning: string | undefined;

      if (markComplete && canComplete) {
        if (!useOutboxStore.getState().online) {
          queueCompletion(false);
          completionWarning = `Payment recorded. Completion for order #${order.dailyToken} is queued and will sync automatically.`;
        } else {
          try {
            const { data: completed } = await api.request({
              method: 'patch',
              url: `/orders/${order._id}`,
              data: { status: 'completed' },
            });
            updated = completed;
          } catch (err) {
            const status = typeof err === 'object' && err !== null && 'response' in err
              ? (err.response as { status?: number } | undefined)?.status
              : undefined;
            if (!status || status === 408 || status === 425 || status === 429 || status >= 500) {
              queueCompletion();
              completionWarning = `Payment recorded. Completion for order #${order.dailyToken} is queued and will sync automatically.`;
            } else {
              completionWarning = `Payment recorded, but order #${order.dailyToken} could not be marked complete: ${getAxiosMessage(err)}`;
            }
          }
        }
      }

      close();
      onOrderUpdated?.(updated);
      const receipt = { label: 'Print receipt', onClick: () => void printSlip(updated, 'receipt') };
      if (completionWarning) {
        toast.warning(completionWarning, receipt);
      } else if (payments) {
        toast.success(`Split recorded for order #${order.dailyToken}${paymentStatus === 'khata' ? ' · Balance added to Khata' : ''}`, receipt);
      } else if (markComplete && canComplete && paymentStatus === 'khata') {
        toast.success(`Order #${order.dailyToken} added to khata and marked complete`, receipt);
      } else if (markComplete && canComplete) {
        toast.success(`Order #${order.dailyToken} paid by ${PAYMENT_LABELS[method]} and marked complete`, receipt);
      } else if (paymentStatus === 'khata') {
        toast.success(`Order #${order.dailyToken} added to khata`, receipt);
      } else {
        toast.success(`Order #${order.dailyToken} paid by ${PAYMENT_LABELS[method]}`, receipt);
      }
    } catch (err) {
      const failure = err as { isAxiosError?: boolean; code?: string; response?: { status?: number } };
      const status = failure?.response?.status;
      // A real HTTP transport failure may have occurred after the server committed.
      // Replay the original key, never create a second payment on reconnect.
      if (failure?.isAxiosError && (!status || status === 408 || status === 425 || status === 429 || status >= 500)) {
        useOutboxStore.getState().setOnline(false);
        queuePayment(false);
        return;
      }
      submittingRef.current = false;
      setSubmitting(false);
      toast.error(getAxiosMessage(err));
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="mb-2 text-sm text-muted">How did the customer pay? Tax depends on it, so each way shows its own total.</p>
      {(!online || order.pendingSync) && <p role="status" className="text-sm text-muted">Record money already received. This payment will sync when the connection returns; do not charge the customer again.</p>}
      {canComplete && (
        <div className="mb-2 border-b border-border pb-3">
          <Checkbox
            checked={markComplete}
            disabled={submitting}
            onChange={(event) => setMarkComplete(event.target.checked)}
            label="Mark order as complete"
          />
        </div>
      )}
      {submitting && <p role="status" className="text-sm text-muted">Recording payment…</p>}
      {split ? (
        <SplitPayment customer={!!order.customerId} busy={submitting} rates={taxByPaymentMethod} totalBy={totalBy} save={recordPayment} />
      ) : (
        <>
          {PAYMENT_METHODS.map((method) => (
            <Button
              key={method}
              variant="outline"
              size="lg"
              className="w-full"
              disabled={submitting}
              aria-busy={submitting}
              onClick={() => void recordPayment(method)}
            >
              <span className="flex-1 text-start">{PAYMENT_LABELS[method]}</span>
              <span className="tabular-nums">{formatRs(totalBy(method))}</span>
            </Button>
          ))}
          {order.customerId && (
            <div className="mt-2 border-t border-border pt-2">
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => void recordPayment('cash', 'khata')}
              >
                <span className="flex-1 text-start">Add to khata</span>
                <span className="tabular-nums">{formatRs(totalBy('cash'))}</span>
              </Button>
            </div>
          )}
        </>
      )}
      <Button variant="ghost" disabled={submitting} onClick={() => setSplit(!split)}>
        {split ? 'Back to single payment' : 'Split bill'}
      </Button>
    </div>
  );
}

/** "Pay" on an unpaid order: one tap to open, one tap on how the customer paid, each with its total after tax. */
export default function PayOrderSheet({ order, onOrderUpdated, className = '' }: PayOrderSheetProps) {
  return (
    <ModalOverlay
      title={`Order #${order.dailyToken}${order.tableName ? ` · Table ${order.tableName}` : ''}`}
      component={({ open }) => (
        <Button variant="outline" icon={Banknote} className={className} aria-label={`Record payment for order ${order.dailyToken}`} onClick={open}>
          Pay
        </Button>
      )}
    >
      {(close) => <PaymentOptions order={order} onOrderUpdated={onOrderUpdated} close={close} />}
    </ModalOverlay>
  );
}

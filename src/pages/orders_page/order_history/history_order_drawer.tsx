import { useRef } from 'react';
import { ChefHat, FileText, MoreHorizontal, Receipt } from 'lucide-react';
import api from '../../../config/api';
import useAuthStore from '../../../store/auth_store';
import getCache from '../../../store/get_cache';
import useOutboxStore from '../../../store/outbox_store';
import type Order from '../../../types/order';
import type OrderRow from '../../../types/order_row';
import Drawer from '../../../ui/drawer/modal';
import DropdownMenu from '../../../ui/dropdown_menu';
import IconButton from '../../../ui/icon_button';
import printSlip from '../../../utils/print_slip';
import toast from '../../../utils/toast';
import OrderRowLine from '../order_row_line';
import HistoryOrderDetails from './history_order_details';

/** Historical rows contain only a summary. Fetch the full order once, on demand, before reprinting. */
export default function HistoryOrderDrawer({ order, showDay }: { order: OrderRow; showDay: boolean }) {
  const busy = useRef(false);
  const print = async (kind: 'receipt' | 'kitchen') => {
    if (busy.current) return;
    const me = useAuthStore.getState().me;
    const branchId = me?.workplace?.branch?._id;
    if (!branchId) return;
    busy.current = true;
    try {
      const url = '/orders/' + order._id;
      const key = getCache.keyOf(url);
      const full = useOutboxStore.getState().online
        ? (await api<Order>({ method: 'GET', url })).data
        : getCache.get(key) as Order | undefined;
      const current = useAuthStore.getState().me;
      if (current?.user.id !== me?.user.id || current?.workplace?.restaurant._id !== me?.workplace?.restaurant._id || current?.workplace?.branch?._id !== branchId) return;
      if (!full || full._id !== order._id || full.branchId !== branchId || !full.items?.length) {
        toast.error('The complete order is unavailable. Reconnect to print.');
        return;
      }
      getCache.set(key, full);
      await printSlip(full, kind);
    } catch {
      toast.error('Could not load the order for printing. Please try again.');
    } finally { busy.current = false; }
  };
  return (
    <Drawer title={`Order #${order.dailyToken}`} component={({ open }) => (
      <OrderRowLine order={order} showDay={showDay} onClick={open} actions={
        <DropdownMenu
          trigger={isOpen => <IconButton icon={MoreHorizontal} variant="ghost" aria-label={`More for order ${order.dailyToken}`} aria-haspopup="menu" aria-expanded={isOpen} />}
          items={[
            { label: 'Details', icon: FileText, onClick: open },
            { label: 'Print kitchen slip', icon: ChefHat, onClick: () => void print('kitchen') },
            { label: 'Print receipt', icon: Receipt, onClick: () => void print('receipt') },
          ]}
        />
      } />
    )}>
      <HistoryOrderDetails id={order._id} />
    </Drawer>
  );
}

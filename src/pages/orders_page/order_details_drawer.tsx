import { useState, type ReactNode } from 'react';
import { ChefHat, Receipt } from 'lucide-react';
import type Order from '../../types/order';
import Drawer from '../../ui/drawer/modal';
import OrderView from '../../components/order_view';
import Button from '../../ui/button';
import printSlip from '../../utils/print_slip';
import PayOrderSheet from './pay_order_sheet';

interface OrderDetailsDrawerProps {
  order: Order;
  payable?: boolean;
  onOrderUpdated?: (order: Order) => void;
  /** What opens it (on a card, the "Details" entry of its menu). */
  trigger: (open: () => void) => ReactNode;
}

/** An order's details in a drawer, with its slips and, while unpaid, payment. */
export default function OrderDetailsDrawer({ order, payable = false, onOrderUpdated, trigger }: OrderDetailsDrawerProps) {
  // One tap, one slip: the buttons wait until the printer has taken it.
  const [printing, setPrinting] = useState(false);
  const print = (kind: 'receipt' | 'kitchen') => {
    setPrinting(true);
    void printSlip(order, kind).finally(() => setPrinting(false));
  };

  return (
    <Drawer
      title={`Order #${order.dailyToken}`}
      component={({ open }) => trigger(open)}
      footer={(close) => (
        <div className="flex w-full flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={Receipt} className="flex-1" disabled={printing} onClick={() => print('receipt')}>
              Print receipt
            </Button>
            <Button variant="outline" icon={ChefHat} className="flex-1" disabled={printing} onClick={() => print('kitchen')}>
              Kitchen slip
            </Button>
          </div>
          {payable && (
            <PayOrderSheet
              order={order}
              onOrderUpdated={(updated) => {
                onOrderUpdated?.(updated);
                close();
              }}
              className="w-full"
            />
          )}
        </div>
      )}
    >
      <OrderView order={order} />
    </Drawer>
  );
}

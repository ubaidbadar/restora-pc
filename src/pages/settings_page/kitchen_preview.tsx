import { useState } from 'react';
import { useController, type Control, type FieldValues } from 'react-hook-form';
import { Printer } from 'lucide-react';
import type Order from '../../types/order';
import type { KitchenLayout } from '@shared/restaurant_settings';
import Button from '../../ui/button';
import Tabs from '../../ui/tabs';
import SectionCard from '../../components/section_card';
import { getBrowserPaperWidth, setBrowserPaperWidth, type BrowserPaperWidth } from '../../utils/browser_paper_width';
import { buildKitchenPrintHtml } from '../../utils/kitchen_print';
import printSampleKitchen from '../../utils/print_sample_kitchen';
import PrintPreviewFrame from './print_preview_frame';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';

type TicketSample = 'new' | 'updated' | 'cancelled';

function sampleOrder(ticket: TicketSample, createdAt: string): Order {
  const base: Order = {
    _id: 'kitchen-sample',
    dailyToken: 'SAMPLE',
    branchId: '',
    type: 'dine_in',
    tableName: 'T1',
    status: 'new',
    customer: { name: 'Ahmed Raza' },
    items: [
      { itemId: 'karahi', name: 'Chicken Karahi', sizeName: 'Half', qty: 1, price: 0 },
      { itemId: 'naan', name: 'Roghni Naan', qty: 2, price: 0 },
      { itemId: 'drink', name: 'Soft Drink (Regular)', qty: 2, price: 0 },
    ],
    subtotal: 0,
    discount: 0,
    taxRate: 0,
    tax: 0,
    deliveryFee: 0,
    total: 0,
    paymentStatus: 'unpaid',
    createdAt,
    updatedAt: createdAt,
  };

  if (ticket === 'updated') {
    return {
      ...base,
      dailyToken: 'SAMPLE CHANGED',
      updatedAt: new Date(new Date(createdAt).getTime() + 4 * 60_000).toISOString(),
      items: [
        { itemId: 'mint', name: 'NEW Mint Margarita', qty: 1, price: 0 },
        { itemId: 'naan', name: 'CANCEL Roghni Naan', sizeId: 'naan-half', qty: 2, price: 0 },
        { itemId: 'naan', name: 'NEW Roghni Naan', sizeId: 'naan-half', qty: 3, price: 0 },
        { itemId: 'drink', name: 'CANCEL Soft Drink (Regular)', qty: 2, price: 0 },
        { itemId: 'karahi', name: 'ALREADY SENT Chicken Karahi', sizeName: 'Half', qty: 1, price: 0 },
      ],
    };
  }

  if (ticket === 'cancelled') {
    return {
      ...base,
      dailyToken: 'SAMPLE CANCELLED',
      status: 'cancelled',
      cancellation: { at: new Date(new Date(createdAt).getTime() + 5 * 60_000).toISOString(), byName: 'Ahmed Raza', note: 'Customer requested cancellation' },
      items: base.items.map(item => ({ ...item, name: 'CANCEL ' + item.name })),
    };
  }

  return base;
}

/** The selected kitchen layout, with sample New, Updated and Cancelled tickets. */
export default function KitchenPreview({ control }: { control: Control<FieldValues> }) {
  const [paper, setPaper] = useState<BrowserPaperWidth>(getBrowserPaperWidth);
  const [ticket, setTicket] = useState<TicketSample>('new');
  const [openedAt] = useState(() => new Date().toISOString());
  const { field } = useController({ control, name: 'kitchen.layout' });
  const selectedLayout = field.value;
  const layout: KitchenLayout = selectedLayout === 'lite' ? 'lite' : 'standard';
  const order = sampleOrder(ticket, openedAt);
  const html = buildKitchenPrintHtml(order, paper === '58' ? 32 : 48, layout);

  const printSample = () => printSampleKitchen({ html, paper, order, layout });
  useReceiptShortcut(printSample);

  return (
    <SectionCard
      title="Kitchen slip preview"
      flush
      wide
      compactHeader
      className="@container/kitchen"
      action={
        <Button
          type="button"
          variant="secondary"
          icon={Printer}
          className="@max-[22rem]/kitchen:size-control @max-[22rem]/kitchen:px-0!"
          onClick={printSample}
        >
          <span className="@max-[22rem]/kitchen:sr-only">Print sample</span>
        </Button>
      }
    >
      <div className="grid gap-3 border-b border-border p-3 @min-[23rem]/kitchen:p-4">
        <Tabs<KitchenLayout>
          name={field.name}
          label="Kitchen slip style"
          showLabel
          fill
          wrap
          equal
          value={layout}
          options={[{ value: 'lite', label: 'Light' }, { value: 'standard', label: 'Standard' }]}
          onChange={field.onChange}
        />
        <Tabs<TicketSample>
          name="kitchen-preview-ticket"
          label="Sample ticket"
          showLabel
          fill
          wrap
          value={ticket}
          options={[
            { value: 'new', label: 'New' },
            { value: 'updated', label: 'Updated' },
            { value: 'cancelled', label: 'Cancelled' },
          ]}
          onChange={setTicket}
        />
        <Tabs<BrowserPaperWidth>
          name="kitchen-preview-paper"
          label="Paper width"
          showLabel
          fill
          wrap
          value={paper}
          options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
          onChange={width => {
            try {
              setBrowserPaperWidth(width);
              setPaper(width);
            } catch {
              toast.error('Could not save paper width.');
            }
          }}
        />
      </div>
      <PrintPreviewFrame html={html} paper={paper} title="Kitchen slip preview" />
    </SectionCard>
  );
}

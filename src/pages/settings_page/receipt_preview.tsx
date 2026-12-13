import { Printer } from 'lucide-react';
import Tabs from '../../ui/tabs';
import Button from '../../ui/button';
import { useState } from 'react';
import { useController, useWatch, type Control, type FieldValues } from 'react-hook-form';
import type Order from '../../types/order';
import { type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import Select from '../../ui/select';
import Toggle from '../../ui/toggle';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
import { buildPrintHtml } from '../../utils/print_order';
import printSampleReceipt from '../../utils/print_sample_receipt';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { buildKitchenPrintHtml } from '../../utils/kitchen_print';
import printSampleKitchen from '../../utils/print_sample_kitchen';
import kitchenSample, { type TicketSample } from './kitchen_sample';
import PrintPreviewFrame from './print_preview_frame';

/** An example bill to judge the layout with. It is always labelled SAMPLE. */
const EXAMPLE: Order = {
  _id: 'example',
  dailyToken: 'SAMPLE',
  branchId: '',
  type: 'dine_in',
  tableName: '1',
  status: 'completed',
  items: [
    { itemId: '1', name: 'Example dish', price: 850, qty: 2 },
    { itemId: '2', name: 'Example dish with a longer name', price: 220, qty: 1 },
    { itemId: '3', name: 'Example drink', price: 80, qty: 1 },
  ],
  subtotal: 2000,
  discount: 0,
  taxRate: 0,
  tax: 0,
  deliveryFee: 0,
  total: 2000,
  paymentMethod: 'cash',
  paymentStatus: 'paid',
  createdAt: '',
  // Shaped like a real code so the QR takes its real room, and readable as an example if scanned.
  verificationCode: 'EXAMPLE_NOT_A_REAL_QR_',
};

export type PreviewKind = 'invoice' | 'kitchen';
export const previewOptions = [
  { value: 'invoice' as const, label: 'Invoice' },
  { value: 'kitchen' as const, label: 'Kitchen' },
];

// Sample choices outlive form resets. Saved print preferences are form fields.
export function usePreviewOptions(initialKind: PreviewKind = 'invoice') {
  const [kind, setKind] = useState<PreviewKind>(initialKind);
  const [kitchenPaper, setKitchenPaper] = useState<BrowserPaperWidth>('80');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [ticket, setTicket] = useState<TicketSample>('new');
  const [openedAt] = useState(() => new Date().toISOString());
  return { kind, setKind, kitchenPaper, setKitchenPaper, paymentMethod, setPaymentMethod, ticket, setTicket, openedAt };
}

interface PreviewProps {
  control: Control<FieldValues>;
  options: ReturnType<typeof usePreviewOptions>;
  fixedKind?: PreviewKind;
  embedded?: boolean;
}

export default function ReceiptPreview({ control, options, fixedKind, embedded = false }: PreviewProps) {
  const { kind, setKind, paymentMethod, setPaymentMethod, ticket, setTicket, openedAt } = options;
  const [printing, setPrinting] = useState(false);
  const kitchen = kind === 'kitchen';
  const { field: invoicePaper } = useController({ control, name: 'printPreferences.paper' });
  const { field: invoiceLayout } = useController({ control, name: 'printPreferences.layout' });
  const { field: { value: showVerificationQr, onChange: setShowVerificationQr } } = useController({ control, name: 'receipt.showVerificationQr' });
  const paper: BrowserPaperWidth = kitchen ? options.kitchenPaper : invoicePaper.value === '58' ? '58' : '80';
  const layout: ReceiptLayout = invoiceLayout.value === 'professional' ? 'professional' : 'light';
  const { field } = useController({ control, name: 'kitchen.layout' });
  const kitchenLayout: KitchenLayout = field.value === 'lite' ? 'lite' : 'standard';
  const [restaurant, logo, ntn, strn, footer, rates] = useWatch({
    control,
    name: ['restaurantName', 'logo', 'receipt.ntn', 'receipt.strn', 'receipt.footer', 'taxByPaymentMethod'],
  });
  const taxRate = Number(rates?.[paymentMethod]) || 0;
  const tax = Math.round((EXAMPLE.subtotal * taxRate) / 100);
  const order = kitchen ? kitchenSample(ticket, openedAt) : { ...EXAMPLE, paymentMethod, createdAt: openedAt, taxRate, tax, total: EXAMPLE.subtotal + tax };
  const header = { restaurant, logo, ntn, strn, footer, showVerificationQr, layout };
  const width = paper === '80' ? 48 : 32;
  const html = kitchen ? buildKitchenPrintHtml(order, width, kitchenLayout) : buildPrintHtml(order, 'receipt', width, header);
  const title = kitchen ? 'Kitchen slip preview' : 'Invoice preview';

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      if (kitchen) await printSampleKitchen({ html, paper, order, layout: kitchenLayout });
      else await printSampleReceipt({ html, paper, order, header });
    } catch {
      toast.error('Could not print the sample. Check your printer and try again.');
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return (
    <section aria-label={title} className={`@container/preview min-w-0 bg-surface ${embedded ? '' : 'rounded-card shadow-card'}`}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 lg:@min-[44rem]/restaurant:min-h-18 @min-[23rem]/preview:px-5">
        <h2 className={`text-heading text-ink ${fixedKind ? '' : 'lg:@min-[44rem]/restaurant:sr-only'}`}>{title}</h2>
        {!fixedKind && <div className="hidden w-fit min-w-0 max-w-full lg:@min-[44rem]/restaurant:block">
          <Select variant="plain" aria-label="Print preview type" value={kind} options={previewOptions}
            onChange={event => setKind(event.target.value as PreviewKind)} />
        </div>}
        <Button type="button" variant="secondary" icon={Printer} title="Print sample"
          className="shrink-0 @max-[23rem]/preview:size-control @max-[23rem]/preview:px-0!"
          disabled={printing} aria-busy={printing} onClick={printSample}>
          <span className="@max-[23rem]/preview:sr-only">{printing ? 'Printing…' : 'Print sample'}</span>
        </Button>
      </header>
      <div className="grid min-w-0 gap-4 border-b border-border p-4 @min-[23rem]/preview:p-5">
        {kitchen ? (
          <Select aria-label="Sample ticket" value={ticket} options={[
              { value: 'new', label: 'New' },
              { value: 'updated', label: 'Updated' },
              { value: 'cancelled', label: 'Cancelled' },
            ]} onChange={event => setTicket(event.target.value as TicketSample)} />
        ) : (
          <Select aria-label="Sample payment" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}
            options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))} />
        )}
        <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/preview:[&_label]:px-2 @min-[22rem]/preview:[&_label]:text-sm">
          <Tabs<BrowserPaperWidth> name="preview-paper" label="Paper width" fill wrap className="grow"
            value={paper} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
            onChange={kitchen ? options.setKitchenPaper : invoicePaper.onChange} />
          {kitchen ? (
            <Tabs<KitchenLayout> name={field.name} label="Kitchen slip style" fill wrap className="grow"
              value={kitchenLayout} options={[{ value: 'lite', label: 'Light' }, { value: 'standard', label: 'Standard' }]}
              onChange={field.onChange} />
          ) : (
            <Tabs<ReceiptLayout> name="preview-style" label="Receipt style" fill wrap className="grow"
              value={layout} options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]}
              onChange={invoiceLayout.onChange} />
          )}
        </div>
        {!kitchen && <Toggle label="Invoice verification QR" checked={!!showVerificationQr}
          onChange={event => setShowVerificationQr(event.target.checked)} />}
      </div>
      <div className={`bg-sunken p-3 @min-[23rem]/preview:p-4 ${embedded ? '' : 'rounded-b-card'}`}>
        <div className="mx-auto w-full max-w-[80mm] overflow-hidden rounded-small bg-surface shadow-card">
          <PrintPreviewFrame html={html} paper={paper} title={kitchen ? title : 'Receipt preview'} />
        </div>
      </div>
    </section>
  );
}

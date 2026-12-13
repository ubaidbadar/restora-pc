import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import Button from '../../ui/button';
import Tabs from '../../ui/tabs';
import type Order from '../../types/order';
import { getBrowserPaperWidth, getReceiptLayout, setBrowserPaperWidth, setReceiptLayout, type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import Select from '../../ui/select';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
import { buildPrintHtml } from '../../utils/print_order';
import printSampleReceipt from '../../utils/print_sample_receipt';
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

export function useInvoicePreviewOptions() {
  const [paper, setPaper] = useState(getBrowserPaperWidth);
  const [layout, setLayout] = useState(getReceiptLayout);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [openedAt] = useState(() => new Date().toISOString());
  return { paper, setPaper, layout, setLayout, paymentMethod, setPaymentMethod, openedAt };
}

interface PreviewProps {
  control: Control<FieldValues>;
  options: ReturnType<typeof useInvoicePreviewOptions>;
}

export default function ReceiptPreview({ control, options }: PreviewProps) {
  const { paper, setPaper, layout, setLayout, paymentMethod, setPaymentMethod, openedAt } = options;
  const [printing, setPrinting] = useState(false);
  const [restaurant, logo, ntn, strn, footer, showVerificationQr, rates] = useWatch({
    control,
    name: ['restaurantName', 'logo', 'receipt.ntn', 'receipt.strn', 'receipt.footer', 'receipt.showVerificationQr', 'taxByPaymentMethod'],
  });
  const taxRate = Number(rates?.[paymentMethod]) || 0;
  const tax = Math.round((EXAMPLE.subtotal * taxRate) / 100);
  const order = { ...EXAMPLE, paymentMethod, createdAt: openedAt, taxRate, tax, total: EXAMPLE.subtotal + tax };
  const header = { restaurant, logo, ntn, strn, footer, showVerificationQr, layout };
  const width = paper === '80' ? 48 : 32;
  const html = buildPrintHtml(order, 'receipt', width, header);

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printSampleReceipt({ html, paper, order, header });
    } catch {
      toast.error('Could not print the sample. Check your printer and try again.');
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return (
    <section aria-label="Invoice preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="flex items-center justify-between gap-2 border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h2 className="text-heading text-ink @min-[44rem]/settings:sr-only">Invoice preview</h2>
        <Button type="button" variant="secondary" icon={Printer} title="Print sample"
          className="ms-auto shrink-0 @max-[23rem]/preview:size-control @max-[23rem]/preview:px-0!"
          disabled={printing} aria-busy={printing} onClick={printSample}>
          <span className="@max-[23rem]/preview:sr-only">{printing ? 'Printing…' : 'Print sample'}</span>
        </Button>
      </header>
      <div className="grid min-w-0 gap-3 border-b border-border p-3 @min-[23rem]/preview:p-4">
        <Select aria-label="Sample payment" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}
          options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))} />
        <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/preview:[&_label]:px-2 @min-[22rem]/preview:[&_label]:text-sm">
          <Tabs<BrowserPaperWidth> name="preview-paper" label="Paper width" fill wrap className="grow"
            value={paper} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
            onChange={next => {
              try { setBrowserPaperWidth(next); setPaper(next); } catch { toast.error('Could not save paper width.'); }
            }} />
          <Tabs<ReceiptLayout> name="preview-style" label="Receipt style" fill wrap className="grow"
            value={layout} options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]}
            onChange={style => {
              try { setReceiptLayout(style); setLayout(style); } catch { toast.error('Could not save receipt style.'); }
            }} />
        </div>
      </div>
      <PrintPreviewFrame html={html} paper={paper} title="Invoice preview" />
    </section>
  );
}

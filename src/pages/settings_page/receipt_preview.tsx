import { Printer } from 'lucide-react';
import Tabs from '../../ui/tabs';
import Button from '../../ui/button';
import { useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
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
import SectionCard from '../../components/section_card';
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

/** The customer receipt as the form stands, saved or not. */
export default function ReceiptPreview({ control }: { control: Control<FieldValues> }) {

  const [paper, setPaper] = useState(getBrowserPaperWidth);
  const [layout, setLayout] = useState(getReceiptLayout);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [printing, setPrinting] = useState(false);
  const [openedAt] = useState(() => new Date().toISOString());
  const [restaurant, logo, ntn, strn, footer, showVerificationQr, rates] = useWatch({
    control,
    name: ['restaurantName', 'logo', 'receipt.ntn', 'receipt.strn', 'receipt.footer', 'receipt.showVerificationQr', 'taxByPaymentMethod'],
  });
  const taxRate = Number(rates?.[paymentMethod]) || 0;
  const tax = Math.round((EXAMPLE.subtotal * taxRate) / 100);
  const sampleOrder = { ...EXAMPLE, paymentMethod, createdAt: openedAt, taxRate, tax, total: EXAMPLE.subtotal + tax };
  const header = { restaurant, logo, ntn, strn, footer, showVerificationQr, layout };
  const html = buildPrintHtml(sampleOrder, 'receipt', paper === '80' ? 48 : 32, header);

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printSampleReceipt({ html, paper, order: sampleOrder, header });
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return (
    <SectionCard
      title="Invoice preview"
      flush
      wide
      compactHeader
      className="@container/receipt"
      action={
        <Button
          type="button" variant="secondary" icon={Printer}
          className="@max-[22rem]/receipt:size-control @max-[22rem]/receipt:px-0!"
          disabled={printing} aria-busy={printing} onClick={printSample}
        >
          <span className="@max-[22rem]/receipt:sr-only">{printing ? 'Printing…' : 'Print sample'}</span>
        </Button>
      }
    >
      <div className="grid gap-3 border-b border-border p-3 @min-[23rem]/receipt:p-4">
        <Select aria-label="Sample payment" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}
          options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))} />
        <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/receipt:[&_label]:px-2 @min-[22rem]/receipt:[&_label]:text-sm">
          <Tabs<BrowserPaperWidth>
            name="preview-paper" label="Paper width" fill wrap className="grow"
            value={paper} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
            onChange={width => {
              try { setBrowserPaperWidth(width); setPaper(width); } catch { toast.error('Could not save paper width.'); }
            }}
          />
          <Tabs<ReceiptLayout>
            name="preview-style" label="Receipt style" fill wrap className="grow"
            value={layout} options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]}
            onChange={style => {
              try { setReceiptLayout(style); setLayout(style); } catch { toast.error('Could not save receipt style.'); }
            }}
          />
        </div>
      </div>
      <PrintPreviewFrame html={html} paper={paper} title="Receipt preview" />
    </SectionCard>
  );
}

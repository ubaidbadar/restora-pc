import { useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import type Order from '../../types/order';
import type Settings from '../../types/settings';
import { getBrowserPaperWidth, getReceiptLayout, setBrowserPaperWidth, setReceiptLayout, type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import { buildPrintHtml, type ReceiptHeader } from '../../utils/print_order';
import printSampleReceipt from '../../utils/print_sample_receipt';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
import Tabs from '../../ui/tabs';
import Select from '../../ui/select';
import PrintPreviewFrame from './print_preview_frame';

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
  verificationCode: 'EXAMPLE_NOT_A_REAL_QR_',
};

export function useInvoicePreviewOptions() {
  const [paper, setPaper] = useState(getBrowserPaperWidth);
  const [layout, setLayout] = useState(getReceiptLayout);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [openedAt] = useState(() => new Date().toISOString());
  return { paper, setPaper, layout, setLayout, paymentMethod, setPaymentMethod, openedAt };
}

export function useInvoicePreview(
  control: Control<FieldValues>,
  options: ReturnType<typeof useInvoicePreviewOptions>,
  settings: Settings,
) {
  const [ntn, strn, footer, showVerificationQr] = useWatch({
    control,
    name: ['receipt.ntn', 'receipt.strn', 'receipt.footer', 'receipt.showVerificationQr'],
  });
  const taxRate = Number(settings.taxByPaymentMethod?.[options.paymentMethod]) || 0;
  const tax = Math.round((EXAMPLE.subtotal * taxRate) / 100);
  const order = {
    ...EXAMPLE,
    paymentMethod: options.paymentMethod,
    createdAt: options.openedAt,
    taxRate,
    tax,
    total: EXAMPLE.subtotal + tax,
  };
  const header: ReceiptHeader = {
    restaurant: settings.restaurantName,
    logo: settings.logo,
    ntn,
    strn,
    footer,
    showVerificationQr: showVerificationQr === true,
    layout: options.layout,
  };
  const width = options.paper === '80' ? 48 : 32;
  const html = buildPrintHtml(order, 'receipt', width, header);
  const [printing, setPrinting] = useState(false);

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printSampleReceipt({ html, paper: options.paper, order, header });
    } catch {
      toast.error('Could not print the sample. Check your printer and try again.');
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return { html, printing, printSample };
}

interface ReceiptPreviewProps {
  html: string;
  options: ReturnType<typeof useInvoicePreviewOptions>;
}

export default function ReceiptPreview({ html, options }: ReceiptPreviewProps) {
  return (
    <section aria-label="Invoice preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h3 className="text-heading text-ink">Invoice preview</h3>
      </header>
      <div className="grid min-w-0 gap-3 border-b border-border p-3 @min-[23rem]/preview:p-4">
        <Select
          aria-label="Sample payment"
          value={options.paymentMethod}
          onChange={event => options.setPaymentMethod(event.target.value as PaymentMethod)}
          options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))}
        />
        <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/preview:[&_label]:px-2 @min-[22rem]/preview:[&_label]:text-sm">
          <Tabs<BrowserPaperWidth>
            name="invoice-preview-paper"
            label="Paper width"
            fill
            wrap
            className="grow"
            value={options.paper}
            options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
            onChange={next => {
              try {
                setBrowserPaperWidth(next);
                options.setPaper(next);
              } catch {
                toast.error('Could not save paper width.');
              }
            }}
          />
          <Tabs<ReceiptLayout>
            name="invoice-preview-style"
            label="Invoice style"
            fill
            wrap
            className="grow"
            value={options.layout}
            options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]}
            onChange={next => {
              try {
                setReceiptLayout(next);
                options.setLayout(next);
              } catch {
                toast.error('Could not save invoice style.');
              }
            }}
          />
        </div>
      </div>
      <PrintPreviewFrame html={html} paper={options.paper} title="Invoice preview" />
    </section>
  );
}

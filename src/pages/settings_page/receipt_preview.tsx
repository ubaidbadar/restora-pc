import { useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import type Order from '../../types/order';
import type Settings from '../../types/settings';
import { getBrowserPaperWidth, getReceiptLayout, type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
import type PaymentMethod from '../../types/payment_method';
import { buildPrintHtml, type ReceiptHeader } from '../../utils/print_order';
import printSampleReceipt from '../../utils/print_sample_receipt';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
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
  paper: BrowserPaperWidth;
}

export default function ReceiptPreview({ html, paper }: ReceiptPreviewProps) {
  return (
    <section aria-label="Invoice preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h3 className="text-heading text-ink">Invoice preview</h3>
      </header>
      <PrintPreviewFrame html={html} paper={paper} title="Invoice preview" />
    </section>
  );
}

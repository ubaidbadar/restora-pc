import { useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import type Order from '../../types/order';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import Select from '../../ui/select';
import Tabs from '../../ui/tabs';
import { buildPrintHtml } from '../../utils/print_order';

/** An example bill to judge the layout with. It is never saved, sent or printed, and says so on its face. */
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
  const [paper, setPaper] = useState<'80' | '58'>('80');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [openedAt] = useState(() => new Date().toISOString());
  const [restaurant, logo, ntn, strn, footer, showVerificationQr, rates] = useWatch({
    control,
    name: ['restaurantName', 'logo', 'receipt.ntn', 'receipt.strn', 'receipt.footer', 'receipt.showVerificationQr', 'taxByPaymentMethod'],
  });
  const taxRate = Number(rates?.[paymentMethod]) || 0;
  const tax = Math.round((EXAMPLE.subtotal * taxRate) / 100);
  const html = buildPrintHtml(
    { ...EXAMPLE, paymentMethod, createdAt: openedAt, taxRate, tax, total: EXAMPLE.subtotal + tax },
    'receipt',
    paper === '80' ? 48 : 32,
    { restaurant, logo, ntn, strn, footer, showVerificationQr },
  );

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full flex-wrap items-end justify-center gap-4">
        <Select label="Sample payment" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}
          options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))} />
        <Tabs showLabel name="paper" label="Paper width" value={paper} onChange={setPaper} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} />
      </div>
      <iframe
        key={paper}
        title="Receipt preview"
        sandbox="allow-same-origin"
        // Paper is white in dark mode too.
        srcDoc={html.replace('</head>', '<style>html { background: white; }</style></head>')}
        onLoad={(event) => {
          const frame = event.currentTarget;
          frame.style.height = `${frame.contentDocument?.body.scrollHeight ?? 0}px`;
        }}
        className={`max-w-full shrink-0 border border-border ${paper === '80' ? 'w-[80mm]' : 'w-[58mm]'}`}
      />
      <p className="text-center text-sm text-muted">An example bill with what you have entered. Your printer may look slightly lighter or darker.</p>
    </div>
  );
}

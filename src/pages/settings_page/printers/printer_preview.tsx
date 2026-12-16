import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { PrinterPreviewContext } from '../../../hooks/usePreviewCalibration';
import useWorkplace from '../../../hooks/useWorkplace';
import type FormComponentProps from '../../../types/form_component_props';
import type Order from '../../../types/order';
import Tabs from '../../../ui/tabs';
import { buildPrintHtml } from '../../../utils/print_order';
import { printerCalibrationSchema, type printTarget } from '../../../utils/printer_calibration';
import KitchenPreview from '../kitchen_preview';
import kitchenSample from '../kitchen_sample';
import ReceiptPreview from '../receipt_preview';

type Props = Pick<FormComponentProps, 'control'> & {
  target: Awaited<ReturnType<typeof printTarget>> | null | undefined;
  selected: 32 | 48;
};

function customerSample(order: Order, taxRate: number): Order {
  const prices: Record<string, number> = { karahi: 850, naan: 60, drink: 100 };
  const items = order.items.map(item => ({ ...item, price: prices[item.itemId] ?? 0 }));
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const tax = Math.round(subtotal * taxRate / 100);
  return {
    ...order, items, subtotal, taxRate, tax, total: subtotal + tax, status: 'completed',
    paymentStatus: 'paid', paymentMethod: 'cash', verificationCode: 'EXAMPLE_NOT_A_REAL_QR_',
  };
}

export default function PrinterPreview({ control, target, selected }: Props) {
  const [calibration, prints] = useWatch({ control, name: ['calibration', 'prints'] });
  const [choice, setChoice] = useState<'receipt' | 'kitchen'>();
  const kind = choice ?? (prints?.includes('kitchen') && !prints.includes('receipt') ? 'kitchen' : 'receipt');
  const [sample] = useState(() => kitchenSample('new', new Date().toISOString()));
  const taxRate = Number(useWorkplace()?.settings?.taxByPaymentMethod?.cash) || 0;
  const draft = printerCalibrationSchema.safeParse(calibration);
  if (target === undefined) return <p className="text-sm text-muted">Checking Windows paper settings…</p>;
  if (!draft.success) return <p className="text-sm text-muted">Correct the margins to see the preview.</p>;

  const { printableMm, printableLeftMm } = target?.calibration ?? {};
  const width = target && printableMm !== undefined ? target.width : selected;
  const paper = width === 32 ? '58' : '80';
  const order = kind === 'receipt' ? customerSample(sample, taxRate) : sample;
  const html = buildPrintHtml(order, kind, width);
  const Preview = kind === 'receipt' ? ReceiptPreview : KitchenPreview;

  return (
    <section className="flex min-w-0 flex-col gap-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-heading text-ink">Print preview</h3>
        <span className="text-sm text-muted">{printableMm ? 'Windows roll' : 'Sample width'} · {paper} mm</span>
      </div>
      <Tabs fill equal wrap name="preview-kind" label="Preview type" value={kind} onChange={setChoice}
        options={[{ value: 'receipt', label: 'Customer' }, { value: 'kitchen', label: 'Kitchen' }]} />
      {printableMm !== undefined && width !== selected && <p className="text-sm text-muted">The Windows roll width takes priority over the selected paper width.</p>}
      {!target && <p className="text-sm text-muted">Windows paper settings unavailable. This preview uses estimated margins.</p>}
      <div className="mx-auto w-full max-w-xs">
        <PrinterPreviewContext.Provider value={{ ...draft.data, printableMm, printableLeftMm }}>
          <Preview html={html} paper={paper} />
        </PrinterPreviewContext.Provider>
      </div>
    </section>
  );
}

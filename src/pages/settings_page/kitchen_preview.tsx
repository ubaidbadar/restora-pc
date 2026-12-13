import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useController, type Control, type FieldValues } from 'react-hook-form';
import type { KitchenLayout } from '@shared/restaurant_settings';
import Button from '../../ui/button';
import Tabs from '../../ui/tabs';
import type Order from '../../types/order';
import { type BrowserPaperWidth } from '../../utils/browser_paper_width';
import { buildKitchenPrintHtml } from '../../utils/kitchen_print';
import printSampleKitchen from '../../utils/print_sample_kitchen';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
import kitchenSample, { type TicketSample } from './kitchen_sample';
import PrintPreviewFrame from './print_preview_frame';

export function useKitchenPreviewOptions() {
  const [paper, setPaper] = useState<BrowserPaperWidth>('80');
  const [ticket, setTicket] = useState<TicketSample>('new');
  const [openedAt] = useState(() => new Date().toISOString());
  return { paper, setPaper, ticket, setTicket, openedAt };
}

interface KitchenPreviewProps {
  control: Control<FieldValues>;
  options: ReturnType<typeof useKitchenPreviewOptions>;
}

export default function KitchenPreview({ control, options }: KitchenPreviewProps) {
  const { field } = useController({ control, name: 'kitchen.layout' });
  const layout: KitchenLayout = field.value === 'lite' ? 'lite' : 'standard';
  const [printing, setPrinting] = useState(false);
  const order: Order = kitchenSample(options.ticket, options.openedAt);
  const width = options.paper === '80' ? 48 : 32;
  const html = buildKitchenPrintHtml(order, width, layout);

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printSampleKitchen({ html, paper: options.paper, order, layout });
    } catch {
      toast.error('Could not print the sample. Check your printer and try again.');
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return (
    <section aria-label="Kitchen slip preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="flex items-center justify-between gap-2 border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h2 className="text-heading text-ink @min-[44rem]/settings:sr-only">Kitchen slip preview</h2>
        <Button type="button" variant="secondary" icon={Printer} title="Print sample"
          className="ms-auto shrink-0 @max-[23rem]/preview:size-control @max-[23rem]/preview:px-0!"
          disabled={printing} aria-busy={printing} onClick={printSample}>
          <span className="@max-[23rem]/preview:sr-only">{printing ? 'Printing…' : 'Print sample'}</span>
        </Button>
      </header>
      <div className="grid min-w-0 gap-3 border-b border-border p-3 @min-[23rem]/preview:p-4">
        <Tabs<TicketSample> name="kitchen-preview-ticket" label="Sample ticket" fill wrap value={options.ticket}
          className="[&_label]:px-2" options={[
            { value: 'new', label: 'New' },
            { value: 'updated', label: 'Updated' },
            { value: 'cancelled', label: 'Cancelled' },
          ]} onChange={options.setTicket} />
        <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/preview:[&_label]:px-2 @min-[22rem]/preview:[&_label]:text-sm">
          <Tabs<BrowserPaperWidth> name="kitchen-preview-paper" label="Paper width" fill wrap className="grow"
            value={options.paper} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} onChange={options.setPaper} />
          <Tabs<KitchenLayout> name={field.name} label="Kitchen slip style" fill wrap className="grow"
            value={layout} options={[{ value: 'lite', label: 'Light' }, { value: 'standard', label: 'Standard' }]}
            onChange={field.onChange} />
        </div>
      </div>
      <PrintPreviewFrame html={html} paper={options.paper} title="Kitchen slip preview" />
    </section>
  );
}

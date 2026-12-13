import type { BrowserPaperWidth } from '../../utils/browser_paper_width';
import Select from '../../ui/select';
import Tabs from '../../ui/tabs';
import PrintPreviewFrame from './print_preview_frame';
import type { TicketSample } from './kitchen_sample';

export interface KitchenPreviewOptions {
  paper: BrowserPaperWidth;
  setPaper: (paper: BrowserPaperWidth) => void;
  ticket: TicketSample;
  setTicket: (ticket: TicketSample) => void;
}

interface KitchenPreviewProps {
  html: string;
  options: KitchenPreviewOptions;
}

export default function KitchenPreview({ html, options }: KitchenPreviewProps) {
  return (
    <section aria-label="Kitchen slip preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h3 className="text-heading text-ink">Kitchen slip preview</h3>
      </header>
      <div className="grid min-w-0 gap-3 border-b border-border p-3 @min-[23rem]/preview:p-4">
        <Select
          aria-label="Sample ticket"
          value={options.ticket}
          onChange={event => options.setTicket(event.target.value as TicketSample)}
          options={[
            { value: 'new', label: 'New' },
            { value: 'updated', label: 'Updated' },
            { value: 'cancelled', label: 'Cancelled' },
          ]}
        />
        <Tabs<BrowserPaperWidth>
          name="kitchen-preview-paper"
          label="Paper width"
          fill
          wrap
          value={options.paper}
          options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
          onChange={options.setPaper}
        />
      </div>
      <PrintPreviewFrame html={html} paper={options.paper} title="Kitchen slip preview" />
    </section>
  );
}

import type { BrowserPaperWidth } from '../../utils/browser_paper_width';
import PrintPreviewFrame from './print_preview_frame';

interface KitchenPreviewProps {
  html: string;
  paper: BrowserPaperWidth;
}

export default function KitchenPreview({ html, paper }: KitchenPreviewProps) {
  return (
    <section aria-label="Kitchen slip preview" className="@container/preview min-w-0 rounded-card bg-surface shadow-card">
      <header className="border-b border-border p-3 @min-[23rem]/preview:px-4">
        <h3 className="text-heading text-ink">Kitchen slip preview</h3>
      </header>
      <PrintPreviewFrame html={html} paper={paper} title="Kitchen slip preview" />
    </section>
  );
}

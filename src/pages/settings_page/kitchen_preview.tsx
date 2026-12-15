import type { BrowserPaperWidth } from '../../utils/browser_paper_width';
import PrintPreviewFrame from './print_preview_frame';

interface KitchenPreviewProps {
  html: string;
  paper: BrowserPaperWidth;
}

export default function KitchenPreview({ html, paper }: KitchenPreviewProps) {
  return (
    <section aria-label="Kitchen slip preview" className="min-w-0">
      <PrintPreviewFrame kind="kitchen" html={html} paper={paper} title="Kitchen slip preview" />
    </section>
  );
}

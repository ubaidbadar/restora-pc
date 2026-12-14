import { useEffect, useRef } from 'react';
import type { BrowserPaperWidth } from '../../utils/browser_paper_width';
import { fitReceiptLogo, receiptReady, rollHeightMm } from '../../utils/print_order';
import { calibratedReceiptHtml, loadBrowserCalibration } from '../../utils/receipt_calibration';

interface PrintPreviewFrameProps {
  html: string;
  paper: BrowserPaperWidth;
  title: string;
}

/** One isolated, physically sized preview frame for invoices and kitchen tickets. */
export default function PrintPreviewFrame({ html, paper, title }: PrintPreviewFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Native destinations each have separate calibration; browser printing uses the selected roll's local profile.
  const desktop = (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true;
  const previewHtml = desktop ? html : calibratedReceiptHtml(html, loadBrowserCalibration(paper));

  useEffect(() => {
    const frame = frameRef.current!;
    let observer: ResizeObserver | undefined;
    let animationFrame = 0;
    const measure = () => {
      observer?.disconnect();
      cancelAnimationFrame(animationFrame);
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      doc.documentElement.style.overflow = 'hidden';
      const body = doc.body;
      if (!body) return;

      const fit = () => {
        const container = frame.parentElement!;
        const width = container.clientWidth;
        if (!width) return;
        fitReceiptLogo(body.ownerDocument);
        const bounds = body.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const scale = width / bounds.width;
        const height = rollHeightMm(bounds.height) * 96 / 25.4;
        frame.style.height = height + 'px';
        frame.style.transform = 'scale(' + scale + ')';
        container.style.height = Math.ceil(height * scale) + container.offsetHeight - container.clientHeight + 'px';
      };

      const scheduleFit = () => {
        if (!frame.isConnected || frame.contentDocument?.body !== body) return;
        cancelAnimationFrame(animationFrame);
        animationFrame = requestAnimationFrame(fit);
      };
      scheduleFit();
      void receiptReady(body.ownerDocument).then(scheduleFit);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(scheduleFit);
        observer.observe(frame.previousElementSibling!);
      }
    };

    frame.addEventListener('load', measure);
    measure();
    return () => {
      frame.removeEventListener('load', measure);
      observer?.disconnect();
      cancelAnimationFrame(animationFrame);
    };
  }, [paper]);

  return (
    <div className="w-full overflow-hidden rounded-card border border-border">
      <div aria-hidden="true" className="h-0 w-full" />
      <iframe
        ref={frameRef}
        style={{ display: 'block', border: 0, width: paper + 'mm', maxWidth: 'none', transformOrigin: 'top left', pointerEvents: 'none' }}
        title={title}
        tabIndex={-1}
        sandbox="allow-same-origin"
        srcDoc={previewHtml}
      />
    </div>
  );
}

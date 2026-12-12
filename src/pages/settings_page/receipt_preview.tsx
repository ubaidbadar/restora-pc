import Button from '../../ui/button';
import { useEffect, useRef, useState } from 'react';
import { useWatch, type Control, type FieldValues } from 'react-hook-form';
import type Order from '../../types/order';
import { getBrowserPaperWidth, getReceiptLayout, setBrowserPaperWidth, setReceiptLayout, type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import Select from '../../ui/select';
import useReceiptShortcut from '../../hooks/useReceiptShortcut';
import toast from '../../utils/toast';
import { buildPrintHtml, printDocument, rollHeightMm } from '../../utils/print_order';
import printOnThisPc from '../../utils/print_on_this_pc';
import SectionCard from '../../components/section_card';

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

const IFRAME = ({ html }: { html: string }) => {
  const frameRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const frame = frameRef.current!;
    let observer: ResizeObserver | undefined;
    let animationFrame = 0;
    const measure = () => {
      observer?.disconnect();
      cancelAnimationFrame(animationFrame);
      const body = frame.contentDocument?.body;
      if (!body) return;
      const fit = () => {
        const height = rollHeightMm(body.getBoundingClientRect().height) * 96 / 25.4;
        const container = frame.parentElement!;
        const scale = Math.min(1, container.clientWidth / frame.offsetWidth);
        frame.style.height = `${height}px`;
        frame.style.transform = `scale(${scale})`;
        container.style.height = `${Math.ceil(height * scale)}px`;
      };
      fit();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => {
          cancelAnimationFrame(animationFrame);
          animationFrame = requestAnimationFrame(fit);
        });
        observer.observe(body);
        observer.observe(frame.parentElement!);
      }
    };

    frame.addEventListener('load', measure);
    measure();
    return () => {
      frame.removeEventListener('load', measure);
      observer?.disconnect();
      cancelAnimationFrame(animationFrame);
    };
  }, []);
  return (
    <div className="flex-1 rounded-controlpb-2 pt-4 mx-auto">
      <iframe
        ref={frameRef}
        title="Receipt preview"
        tabIndex={-1}
        sandbox="allow-same-origin"
        srcDoc={html}
      />
    </div>
  );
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
    if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ !== true) {
      printDocument(html, paper);
      return;
    }
    setPrinting(true);
    let failure = '';
    try {
      const sent = await printOnThisPc(
        sampleOrder,
        'receipt',
        undefined,
        message => { failure = message; },
        { width: paper === '80' ? 48 : 32, header },
      );
      if (sent) {
        toast.success('Sample receipt submitted to Windows. Check printer output.');
      } else {
        toast.warning(failure || 'Could not submit the sample receipt to Windows.', {
          label: 'Open print dialog',
          onClick: () => printDocument(html, paper),
        });
      }
    } catch (error) {
      toast.warning(error instanceof Error ? error.message : 'Could not print the sample receipt.', {
        label: 'Open print dialog',
        onClick: () => printDocument(html, paper),
      });
    } finally {
      setPrinting(false);
    }
  };
  useReceiptShortcut(printSample);

  return (
    <SectionCard
      title="Invoice preview"
      flush
      className="flex-col flex [&>div]:flex-1 [&>div]:flex [&>div]:flex-col"
    >
      <div className="text-sm grid grid-cols-2 gap-4 p-4 pb-6 border-b border-border">
        <div className="col-span-2">
          <Select className="min-w-0" label="Sample payment" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}
            options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))} />
        </div>
        <Select className="min-w-0" label="Paper width" value={paper} onChange={event => {
          const width = event.target.value as BrowserPaperWidth;
          try { setBrowserPaperWidth(width); setPaper(width); } catch { toast.error('Could not save paper width.'); }
        }}
          options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} />
        <Select className="min-w-0" label="Receipt style" value={layout} onChange={event => {
          const style = event.target.value as ReceiptLayout;
          try { setReceiptLayout(style); setLayout(style); } catch { toast.error('Could not save receipt style.'); }
        }} options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]} />
      </div>
      <IFRAME html={html} />
      <footer className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-end gap-3 rounded-b-card border-t border-border bg-surface px-5 mt-5 py-3 sm:px-6 lg:bottom-0">
        <Button
          type="button"
          disabled={printing}
          onClick={printSample}
        >
          {printing ? 'Printing sample…' : 'Print sample'}
        </Button>
      </footer>
    </SectionCard>
  );
}

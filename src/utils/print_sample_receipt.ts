import type Order from '../types/order';
import type { BrowserPaperWidth } from './browser_paper_width';
import { printDocument, type ReceiptHeader } from './print_order';
import printOnThisPc from './print_on_this_pc';
import toast from './toast';

interface SampleReceipt {
  html: string;
  paper: BrowserPaperWidth;
  order: Order;
  header: ReceiptHeader;
}

export default async function printSampleReceipt({ html, paper, order, header }: SampleReceipt) {
  const openDialog = () => printDocument(html, paper);
  if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ !== true) {
    return openDialog();
  }

  let failure = '';
  try {
    const sent = await printOnThisPc(order, 'receipt', undefined, message => { failure = message; }, {
      width: paper === '80' ? 48 : 32,
      header,
    });
    if (sent) {
      toast.success('Sample receipt submitted to Windows. Check printer output.');
      return;
    }
  } catch (error) {
    if (error instanceof Error) failure = error.message;
  }
  toast.warning(failure || 'Could not submit the sample receipt to Windows.', {
    label: 'Open print dialog',
    onClick: openDialog,
  });
}

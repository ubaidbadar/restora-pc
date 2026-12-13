import type Order from '../types/order';
import type { BrowserPaperWidth } from './browser_paper_width';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { printDocument } from './print_order';
import printOnThisPc from './print_on_this_pc';
import toast from './toast';

interface SampleKitchenSlip {
  html: string;
  paper: BrowserPaperWidth;
  order: Order;
  layout: KitchenLayout;
}

/** Prints the exact unsaved kitchen preview through the native Windows HTML printer when available. */
export default async function printSampleKitchen({ html, paper, order, layout }: SampleKitchenSlip) {
  const openDialog = () => printDocument(html, paper);
  if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ !== true) {
    return openDialog();
  }

  let failure = '';
  try {
    const sent = await printOnThisPc(order, 'kitchen', undefined, message => { failure = message; }, {
      width: paper === '80' ? 48 : 32,
      kitchenLayout: layout,
      ignoreKitchenCategories: true,
    });
    if (sent) {
      toast.success('Sample kitchen slip submitted to Windows. Check printer output.');
      return;
    }
  } catch (error) {
    if (error instanceof Error) failure = error.message;
  }
  toast.warning(failure || 'Could not submit the sample kitchen slip to Windows.', {
    label: 'Open print dialog',
    onClick: openDialog,
  });
}

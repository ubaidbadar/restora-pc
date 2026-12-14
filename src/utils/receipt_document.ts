import type Order from '../types/order';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { buildKitchenPrintHtml } from './kitchen_print';
import { buildPrintHtml, mountPrintFrame, type ReceiptHeader } from './print_order';
import toast from './toast';
import { calibratedReceiptHtml, type PrinterCalibration } from './printer_calibration';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = setTimeout(() => reject(new Error('Receipt image timed out')), 8000);
    image.onload = () => { clearTimeout(timeout); resolve(image); };
    image.onerror = () => { clearTimeout(timeout); reject(new Error('Receipt image failed to load')); };
    image.src = src;
  });
}

async function embeddedLogo(source: string | undefined, bytes?: number[]): Promise<string | undefined> {
  let url: string | undefined;
  try {
    if (bytes?.length) {
      url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)]));
    } else if (source?.startsWith('data:image/')) {
      url = source;
    } else {
      return;
    }
    const image = await loadImage(url);
    const ratio = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot create receipt logo canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = 'grayscale(1)';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  }
}

async function preparePrintDocument(html: string, width: 32 | 48, calibration?: PrinterCalibration): Promise<{ html: string; heightMm: number }> {
  const { frame, ready } = mountPrintFrame(calibratedReceiptHtml(html, calibration), width === 32 ? '58' : '80');
  try {
    const { doc, heightMm } = await ready;
    const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
    const embedded = '<!doctype html>' + doc.documentElement.outerHTML.replace('<head>', '<head>' + policy);
    if (new TextEncoder().encode(embedded).length > 1_800_000) throw new Error('Embedded print document is too large');
    return { html: embedded, heightMm };
  } finally {
    frame.remove();
  }
}

/** Prepare a self-contained HTML receipt for the native WebView2 print engine. */
export async function prepareReceiptDocument(order: Order, width: 32 | 48, header: ReceiptHeader, logoData?: number[], calibration?: PrinterCalibration): Promise<{ html: string; heightMm: number }> {
  const logo = await embeddedLogo(header.logo, logoData).catch(() => undefined);
  if (header.logo && !logo) toast.warning('The logo could not be loaded, so the receipt prints without it.');
  return preparePrintDocument(buildPrintHtml(order, 'receipt', width, { ...header, logo }), width, calibration);
}

/** Prepare the same centralized kitchen HTML used by browser preview and browser printing. */
export async function prepareKitchenDocument(order: Order, width: 32 | 48, layout: KitchenLayout = 'standard', calibration?: PrinterCalibration): Promise<{ html: string; heightMm: number }> {
  return preparePrintDocument(buildKitchenPrintHtml(order, width, layout), width, calibration);
}

import type Order from '../types/order';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { buildKitchenPrintHtml } from './kitchen_print';
import { buildPrintHtml, mountPrintFrame, type ReceiptHeader } from './print_order';
import toast from './toast';
import { calibratedReceiptHtml, measuredProfile, type PrintProfile } from './printer_calibration';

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

type PrintDocument = { heightMm: number } & (
  { html: string } | { png: number[]; printableMm: number }
);

// Snapshot the measured HTML itself, including embedded fonts, logo and QR.
// Only the Windows driver path consumes this transient raster.
async function thermalArtwork(doc: Document) {
  const { width, height } = doc.body.getBoundingClientRect();
  const scale = Math.min(4, Math.sqrt(11_990_000 / (width * height)), 19999 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1200, Math.floor(width * scale));
  canvas.height = Math.ceil(height * canvas.width / width);
  const markup = new XMLSerializer().serializeToString(doc.documentElement);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
  const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Cannot render thermal receipt');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let ink = 0;
  for (let i = 0; i < pixels.length && ink < 20; i += 16) if (pixels[i]! < 180) ink++;
  if (ink < 20) throw Error('Blank thermal receipt');
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(Error('Cannot encode thermal receipt')), 'image/png'));
  if (blob.size > 2 * 1024 * 1024) throw Error('Thermal receipt is too large');
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

async function preparePrintDocument(html: string, width: 32 | 48, calibration?: PrintProfile, reflowed = false): Promise<PrintDocument> {
  const { frame, ready } = mountPrintFrame(calibratedReceiptHtml(html, calibration), width === 32 ? '58' : '80');
  try {
    const { doc, heightMm, pageHeightMm } = await ready;
    if (calibration?.printableMm !== undefined) {
      // Validate the actual custom form before rasterisation. Reflow the
      // source once if its imageable width differs from the queue default.
      const profile = await measuredProfile(calibration, width, heightMm);
      if (profile.printableMm !== calibration.printableMm) {
        if (reflowed) throw Error('The printer changed its printable area twice. Check the roll form.');
        return preparePrintDocument(html, width, profile, true);
      }
      return { png: await thermalArtwork(doc), printableMm: calibration.printableMm, heightMm };
    }
    const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
    const embedded = '<!doctype html>' + doc.documentElement.outerHTML.replace('<head>', '<head>' + policy);
    if (new TextEncoder().encode(embedded).length > 1_800_000) throw new Error('Embedded print document is too large');
    return { html: embedded, heightMm: pageHeightMm };
  } finally {
    frame.remove();
  }
}

/** Prepare a self-contained HTML receipt for the selected Windows driver. */
export async function prepareReceiptDocument(order: Order, width: 32 | 48, header: ReceiptHeader, logoData?: number[], calibration?: PrintProfile): Promise<PrintDocument> {
  const logo = await embeddedLogo(header.logo, logoData).catch(() => undefined);
  if (header.logo && !logo) toast.warning('The logo could not be loaded, so the receipt prints without it.');
  return preparePrintDocument(buildPrintHtml(order, 'receipt', width, { ...header, logo }), width, calibration);
}

/** Prepare the same centralized kitchen HTML used by browser preview and browser printing. */
export async function prepareKitchenDocument(order: Order, width: 32 | 48, layout: KitchenLayout = 'standard', calibration?: PrintProfile): Promise<PrintDocument> {
  return preparePrintDocument(buildKitchenPrintHtml(order, width, layout), width, calibration);
}

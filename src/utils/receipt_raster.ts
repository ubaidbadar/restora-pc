import type Order from '../types/order';
import { buildPrintHtml, rollHeightMm, type ReceiptHeader } from './print_order';
import toast from './toast';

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

/** Use the browser receipt markup/CSS for silent native receipt printing. */
export async function renderReceiptPng(order: Order, width: 32 | 48, header: ReceiptHeader, logoData?: number[]): Promise<number[]> {
  // A decorative logo must never prevent the financial receipt from printing.
  // Keep the exact approved layout whenever the logo is available.
  const logo = await embeddedLogo(header.logo, logoData).catch(() => undefined);
  if (header.logo && !logo) toast.warning('The logo could not be loaded, so the receipt prints without it.');
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + (width === 32 ? 48 : 72) + 'mm;height:1px;border:0;visibility:hidden';
  frame.srcdoc = buildPrintHtml(order, 'receipt', width, { ...header, logo });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Receipt layout timed out')), 8000);
      frame.addEventListener('load', () => { clearTimeout(timeout); resolve(); }, { once: true });
      document.body.appendChild(frame);
    });
    const doc = frame.contentDocument;
    if (!doc) throw new Error('Receipt layout unavailable');
    await Promise.all(Array.from(doc.images, image => image.decode()));
    await doc.fonts.ready;
    const bounds = doc.body.getBoundingClientRect();
    const w = Math.ceil(bounds.width);
    const h = Math.ceil(bounds.height);
    if (doc.body.scrollWidth > w + 1) throw new Error('Receipt content exceeds paper width');
    if (w <= 0 || h <= 0 || h > 10000 || w > 400) throw new Error('Invalid receipt dimensions');
    const sheet = doc.createElement('div');
    sheet.className = 'receipt-sheet ' + doc.body.className;
    sheet.style.cssText = 'margin:0;background:white;width:' + bounds.width + 'px';
    const styles = doc.createElement('style');
    styles.textContent = Array.from(doc.querySelectorAll('style'), style => style.textContent).join('\n');
    sheet.appendChild(styles);
    for (const child of Array.from(doc.body.childNodes)) sheet.appendChild(child.cloneNode(true));
    const markup = new XMLSerializer().serializeToString(sheet);
    // Render the SVG at its actual high-resolution intrinsic dimensions, not
    // a low-resolution image enlarged after it was decoded.
    const scale = Math.min(4, Math.sqrt(12_000_000 / (w * h)), 20_000 / h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(w * scale);
    // Round only the final pixel dimensions. Rounding CSS width first can
    // noticeably shorten a long receipt on a narrow roll.
    canvas.height = Math.ceil(canvas.width * bounds.height / bounds.width);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + canvas.width + '" height="' + canvas.height + '" viewBox="0 0 ' + bounds.width + ' ' + bounds.height + '"><foreignObject width="100%" height="100%">' + markup + '</foreignObject></svg>';
    const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot render receipt');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 16) if ((pixels[i] ?? 255) < 180) ink++;
    if (ink < 20) throw new Error('Receipt rendering produced a blank image');
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Receipt image encoding failed')), 'image/png'));
    if (blob.size > 2 * 1024 * 1024) throw new Error('Receipt image is too large');
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  } finally {
    frame.remove();
  }
}


/** Prepare a self-contained HTML receipt for the native WebView2 print engine. */
export async function prepareReceiptDocument(order: Order, width: 32 | 48, header: ReceiptHeader, logoData?: number[]): Promise<{ html: string; heightMm: number }> {
  const logo = await embeddedLogo(header.logo, logoData).catch(() => undefined);
  if (header.logo && !logo) toast.warning('The logo could not be loaded, so the receipt prints without it.');
  const html = buildPrintHtml(order, 'receipt', width, { ...header, logo });
  const paper = width === 32 ? 58 : 80;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + paper + 'mm;height:1px;border:0;visibility:hidden';
  frame.srcdoc = html;
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Receipt layout timed out')), 8000);
      frame.addEventListener('load', () => { clearTimeout(timeout); resolve(); }, { once: true });
      document.body.appendChild(frame);
    });
    const doc = frame.contentDocument;
    if (!doc) throw new Error('Receipt layout unavailable');
    await Promise.all(Array.from(doc.images, image => image.decode()));
    await doc.fonts.ready;
    const bounds = doc.body.getBoundingClientRect();
    if (bounds.height <= 0 || bounds.height > 10000 || doc.body.scrollWidth > Math.ceil(bounds.width) + 1) {
      throw new Error('Receipt does not fit the selected paper');
    }
    const heightMm = rollHeightMm(bounds.height);
    const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
    const page = '<style>@page { size: ' + paper + 'mm ' + heightMm + 'mm; margin: 0; }</style>';
    const embedded = html.replace('<head>', '<head>' + policy).replace('</head>', page + '</head>');
    if (new TextEncoder().encode(embedded).length > 1_800_000) throw new Error('Embedded receipt document is too large');
    return { html: embedded, heightMm };
  } finally {
    frame.remove();
  }
}

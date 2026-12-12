export type BrowserPaperWidth = '58' | '80';

const storageKey = 'restora-browser-paper-width';

export function getBrowserPaperWidth(): BrowserPaperWidth {
  try {
    return localStorage.getItem(storageKey) === '58' ? '58' : '80';
  } catch {
    return '80';
  }
}

export function setBrowserPaperWidth(width: BrowserPaperWidth) {
  localStorage.setItem(storageKey, width);
}

export type ReceiptLayout = 'light' | 'professional';
const layoutKey = 'restora-receipt-layout';

export function getReceiptLayout(): ReceiptLayout {
  try {
    return localStorage.getItem(layoutKey) === 'professional' ? 'professional' : 'light';
  } catch {
    return 'light';
  }
}

export function setReceiptLayout(layout: ReceiptLayout) {
  localStorage.setItem(layoutKey, layout);
}

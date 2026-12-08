import offlineDb from './offline_db';
import { invoke } from '@tauri-apps/api/core';

const MAX = 5 * 1024 * 1024;
const DATA = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i;

/** The saved logo may be an uploaded data URL, not a remote address. Remote logos are cached per restaurant. */
export default async function receiptLogo(url: unknown, restaurantId: string): Promise<number[] | undefined> {
  if (typeof url !== 'string' || !url || !restaurantId) return;
  if (DATA.test(url)) {
    const encoded = url.slice(url.indexOf(',') + 1);
    if (encoded.length > Math.ceil(MAX * 4 / 3) + 4) return;
    try {
      const data = atob(encoded);
      if (!data.length || data.length > MAX) return;
      return Array.from(data, char => char.charCodeAt(0));
    } catch { return; }
  }
  const source = url.startsWith('/uploads/') ? 'https://restora.live' + url : url;
  if (!source.startsWith('https://')) return;
  const key = 'receipt-logo:' + restaurantId + ':' + source;
  try {
    const cached = await offlineDb.get<Uint8Array>(key);
    if (cached instanceof Uint8Array && cached.length > 0 && cached.length <= MAX) return Array.from(cached);
  } catch { /* An unavailable cache must not prevent printing. */ }
  let bytes: Uint8Array | undefined;
  try {
    const response = await fetch(source, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(4000) });
    if (!response.ok || !response.body) throw new Error('Logo download failed');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        length += next.value.byteLength;
        if (length > MAX) { await reader.cancel(); throw new Error('Logo too large'); }
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    if (!length) throw new Error('Empty logo');
    bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  } catch {
    // Native HTTPS reads are restricted to Restora-owned uploads and public R2
    // buckets. The browser may display an image whose CDN disallows canvas CORS.
    if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ !== true) return;
    try {
      const data = await invoke<number[]>('native_receipt_logo', { url: source });
      if (data.length && data.length <= MAX) bytes = Uint8Array.from(data);
    } catch { return; }
  }
  if (!bytes?.length) return;
  await offlineDb.set(key, bytes).catch(() => undefined);
  return Array.from(bytes);
}

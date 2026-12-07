import offlineDb from './offline_db';

const MAX = 2 * 1024 * 1024;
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
  if (!url.startsWith('https://')) return;
  const key = 'receipt-logo:' + restaurantId + ':' + url;
  try {
    const cached = await offlineDb.get<Uint8Array>(key);
    if (cached instanceof Uint8Array && cached.length > 0 && cached.length <= MAX) return Array.from(cached);
    const response = await fetch(url, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(4000) });
    if (!response.ok || !response.body) return;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        length += next.value.byteLength;
        if (length > MAX) { await reader.cancel(); return; }
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    if (!length) return;
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    await offlineDb.set(key, bytes);
    return Array.from(bytes);
  } catch { return; }
}

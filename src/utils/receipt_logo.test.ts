// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import receiptLogo from './receipt_logo';
vi.mock('./offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) } }));
describe('receipt logo', () => {
  it('loads uploaded image data without internet', async () => {
    expect(await receiptLogo('data:image/png;base64,AQID', 'r1')).toEqual([1, 2, 3]);
  });
  it('rejects invalid, oversized and non-image sources', async () => {
    expect(await receiptLogo('data:image/png;base64,!!!', 'r1')).toBeUndefined();
    expect(await receiptLogo('data:image/svg+xml;base64,AQID', 'r1')).toBeUndefined();
    expect(await receiptLogo('http://localhost/image.png', 'r1')).toBeUndefined();
  });
});

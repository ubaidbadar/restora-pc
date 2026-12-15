// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import api from '../config/api';
import sampleMe from '../test/sample_me';
import useAuthStore from '../store/auth_store';
import { connectDesktopPrinting, desktopPrintScope, pollDesktopPrinting } from './desktop_print_connection';
import type Order from '../types/order';
import { prepareKitchenDocument } from './receipt_document';
const client = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn(), get: vi.fn() }));
const storage = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./receipt_document', { spy: true });
vi.mock('axios', () => ({ default: { create: () => client, isAxiosError: (e: unknown) => !!(e as { isAxiosError?: boolean })?.isAxiosError } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
// jsdom cannot measure paper. Keep the real ticket rendering and document packaging.
vi.mock('./print_order', async (importOriginal) => ({
  ...await importOriginal<typeof import('./print_order')>(),
  mountPrintFrame: (html: string) => ({
    frame: document.createElement('iframe'),
    ready: Promise.resolve({ doc: new DOMParser().parseFromString(html, 'text/html'), heightMm: 119.5, pageHeightMm: 120 }),
  }),
}));
vi.mock('../config/api', () => ({ default: { post: vi.fn(), patch: vi.fn() } }));
vi.mock('./offline_db', () => ({ default: { get: vi.fn(async (key: string) => storage.get(key)), set: vi.fn(async (key: string, value: unknown) => { storage.set(key, value); return key; }), clear: vi.fn() } }));
const printer = { systemName: 'Kitchen', label: 'Kitchen', prints: ['kitchen'], categoryIds: [], width: 32, copies: 2, present: true };
const order = { _id: 'o1', dailyToken: 1, branchId: 'b1', type: 'takeaway', status: 'new', createdAt: '2026-12-13T09:00:00.000Z', items: [{ itemId: 'd1', name: 'Karahi', qty: 1, price: 100 }] } as Order;
const job = { _id: 'job1', printer: 'Kitchen', kind: 'kitchen', orderKey: 'stable-key', width: 32, copies: 2, order, header: {} };
let sequence = 0;
async function connect() {
  const me = sampleMe();
  me.user.id = 'print-test-' + (++sequence);
  useAuthStore.getState().setMe(me);
  vi.mocked(invoke).mockResolvedValue([{ name: 'Kitchen', isDefault: true }]);
  vi.mocked(api.post).mockResolvedValue({ data: { _id: 'pc1', branchId: 'b1', client: 'desktop', pairing: { code: '123456' } } });
  client.post.mockResolvedValueOnce({ data: { token: 'desktop-token', agent: { _id: 'pc1', branchId: 'b1' }, printers: [printer] } });
  await connectDesktopPrinting('Restora PC');
  vi.mocked(invoke).mockImplementation(async command => command === 'native_printers' ? [{ name: 'Kitchen', isDefault: true }] : command === 'native_printer_geometry' ? { paperWidthMm: 210, printableWidthMm: 200, leftMm: 5 } : { printed: true });
  client.put.mockResolvedValue({ data: { printers: [printer] } });
  client.get.mockResolvedValue({ data: [job] });
  client.post.mockClear();
  return desktopPrintScope();
}
beforeEach(() => { vi.resetAllMocks(); storage.clear(); });
describe('cloud print queue', () => {
  it('submits exact destination and Windows paper width before acknowledging', async () => {
    const scope = await connect();
    await pollDesktopPrinting(scope, () => true);
    expect(prepareKitchenDocument).toHaveBeenCalledWith(order, 32, 'standard', expect.objectContaining({ darkerText: true }));
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({ orderKey: 'stable-key', branchId: 'b1', printer: 'Kitchen', width: 32, copies: 1,
      receiptDocument: { heightMm: 120, html: expect.stringContaining('standard new paper-58') },
    }) });
    expect(client.post).toHaveBeenCalledWith('/jobs/job1', { status: 'printed' }, expect.objectContaining({ headers: { Authorization: 'Bearer desktop-token' } }));
    expect(vi.mocked(invoke).mock.invocationCallOrder.at(-1)).toBeLessThan(client.post.mock.invocationCallOrder[0]!);
  });
  it('does not acknowledge failed printing, retries with identical native key', async () => {
    const scope = await connect();
    vi.mocked(invoke).mockImplementation(async command => {
      if (command === 'native_printers') return [{ name: 'Kitchen', isDefault: true }];
      if (command === 'native_printer_geometry') return { paperWidthMm: 210, printableWidthMm: 200, leftMm: 5 };
      throw new Error('Printer unplugged');
    });
    await pollDesktopPrinting(scope, () => true);
    expect(client.post).not.toHaveBeenCalled();
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printers' ? [{ name: 'Kitchen', isDefault: true }] : command === 'native_printer_geometry' ? { paperWidthMm: 210, printableWidthMm: 200, leftMm: 5 } : { printed: true });
    await pollDesktopPrinting(scope, () => true);
    expect(client.post).toHaveBeenCalledTimes(1);
    const submissions = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print');
    expect(submissions[0]).toEqual(submissions[1]);
  });
  it('retries the same key after an acknowledgement is lost', async () => {
    const scope = await connect();
    client.post.mockRejectedValueOnce(new Error('Lost response')).mockResolvedValueOnce({ data: { success: true } });
    await pollDesktopPrinting(scope, () => true);
    await pollDesktopPrinting(scope, () => true);
    const submissions = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print');
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toEqual(submissions[1]);
    expect(client.post).toHaveBeenCalledTimes(2);
  });
  it('never prints another branch or an unconfigured destination', async () => {
    const scope = await connect();
    client.get.mockResolvedValue({ data: [{ ...job, order: { ...order, branchId: 'other' } }, { ...job, printer: 'Removed' }] });
    await pollDesktopPrinting(scope, () => true);
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print')).toHaveLength(0);
    expect(client.post).not.toHaveBeenCalled();
  });
  it('stops immediately if the restaurant changes while fetching jobs', async () => {
    const scope = await connect();
    client.get.mockImplementation(async () => { useAuthStore.getState().setMe(null); return { data: [job] }; });
    await pollDesktopPrinting(scope, () => true);
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print')).toHaveLength(0);
    expect(client.post).not.toHaveBeenCalled();
  });
  it('never runs overlapping polls for the same account and branch', async () => {
    const scope = await connect();
    await Promise.all([pollDesktopPrinting(scope, () => true), pollDesktopPrinting(scope, () => true)]);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.post).toHaveBeenCalledTimes(1);
  });
});

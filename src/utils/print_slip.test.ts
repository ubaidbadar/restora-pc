// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../config/api';
import useAuthStore from '../store/auth_store';
import sampleMe from '../test/sample_me';
import type Order from '../types/order';
import { invoke } from '@tauri-apps/api/core';
import printOrder from './print_order';
import printSlip from './print_slip';
import printOnThisPc from './print_on_this_pc';

vi.mock('./desktop_print_connection', () => ({ desktopPrintScope: () => 'test-scope', loadPrinterAssignments: async () => [], listWindowsPrinters: async () => [{ name: 'Windows default', isDefault: true }] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../config/api', () => ({ default: { post: vi.fn() } }));
vi.mock('./print_order', () => ({ default: vi.fn() }));
vi.mock('./print_on_this_pc', () => ({ default: vi.fn() }));
vi.mock('./offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));
const post = vi.mocked(api.post) as unknown as ReturnType<typeof vi.fn>;

const order = { _id: 'A1', dailyToken: 'A-1', type: 'takeaway', items: [{ itemId: 'm1', name: 'Karahi', qty: 1, price: 1400 }] } as unknown as Order;

describe('printSlip', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    post.mockReset();
    vi.mocked(invoke).mockReset();
    vi.mocked(printOrder).mockReset();
    vi.mocked(printOnThisPc).mockReset();
    vi.mocked(printOnThisPc).mockResolvedValue(true);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.getState().setMe(sampleMe());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
  });

  it('queues the slip at the backend and prints nothing here', async () => {
    post.mockResolvedValue({ data: { queued: 1 } });
    await printSlip(order, 'kitchen');
    expect(post).toHaveBeenCalledWith('/print-jobs', { orderId: 'A1', kind: 'kitchen' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printOrder).not.toHaveBeenCalled();
  });

  it('without internet uses browser printing, never localhost', async () => {
    post.mockRejectedValue(new Error('Network Error'));
    await printSlip(order, 'kitchen');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printOrder).toHaveBeenCalledWith({ ...order, dailyToken: 'A-1 REPRINT' }, 'kitchen');
  });
  it('unsynced orders do not reach the backend or legacy agent', async () => {
    await printSlip({ ...order, pendingSync: true }, 'kitchen');
    expect(post).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printOrder).toHaveBeenCalled();
  });
  it('in Tauri desktop uses only the native Windows printer, never backend queues, an agent or browser print', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    await printSlip(order, 'kitchen');
    expect(printOnThisPc).toHaveBeenCalledWith({ ...order, dailyToken: 'A-1 REPRINT' }, 'kitchen', undefined, expect.any(Function));
    expect(post).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printOrder).not.toHaveBeenCalled();
  });

  it('if native printing fails, never falls back to an agent or opens a browser dialog', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(printOnThisPc).mockResolvedValue(false);
    await printSlip(order, 'kitchen');
    expect(post).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(printOrder).not.toHaveBeenCalled();
  });

});

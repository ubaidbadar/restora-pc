// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import useAuthStore from '../store/auth_store';
import sampleMe from '../test/sample_me';
import type Order from '../types/order';
import printOnThisPc from './print_on_this_pc';
import { renderReceiptPng } from './receipt_raster';
import { setLocalPrinter, setLocalPrintOptions, setPrinterMode } from './printer_mode';
// jsdom has no canvas or layout engine; the real renderer is independently tested in Chromium and Windows PDF CI.
vi.mock('./receipt_raster', () => ({ renderReceiptPng: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./desktop_print_connection', () => ({ desktopPrintScope: () => 'test-scope', loadDesktopConnection: async () => undefined }));
vi.mock('./offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));
const order = { _id: 'k1', dailyToken: 'A-3', branchId: 'b1', type: 'takeaway', items: [{ itemId: 'm1', name: 'Karahi', qty: 1, price: 1400 }] } as unknown as Order;
describe('native printing', () => {
  const fetchMock = vi.fn();
  beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset(); vi.mocked(invoke).mockReset(); vi.mocked(renderReceiptPng).mockReset(); vi.mocked(renderReceiptPng).mockResolvedValue([137, 80, 78, 71]); useAuthStore.getState().setMe(sampleMe()); });
  afterEach(() => { vi.unstubAllGlobals(); delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__; });
  it('browser never contacts an old agent', async () => { expect(await printOnThisPc(order, 'kitchen', 'k1')).toBe(false); expect(fetchMock).not.toHaveBeenCalled(); expect(invoke).not.toHaveBeenCalled(); });
  it('honors locally selected printer, paper width, copies and driver mode without backend pairing', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    setLocalPrinter('receipt', 'Custom virtual printer');
    setLocalPrintOptions('receipt', { width: 32, copies: 2 });
    setPrinterMode('Custom virtual printer', 'driver');
    vi.mocked(invoke).mockResolvedValue({ printed: true });
    expect(await printOnThisPc(order, 'receipt', 'r1')).toBe(true);
    expect(renderReceiptPng).toHaveBeenCalledWith(order, 32, expect.objectContaining({ restaurant: 'Test Grill', branch: 'Main' }), undefined);
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({
      printer: 'Custom virtual printer', width: 32, copies: 2, receiptPng: [137, 80, 78, 71], printerModes: { 'Custom virtual printer': 'driver' },
    }) });
  });
  it('does not send a broken receipt to the printer when artwork generation fails', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(renderReceiptPng).mockRejectedValueOnce(new Error('Rendering failed'));
    expect(await printOnThisPc(order, 'receipt', 'r1')).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
  it('native printing uses IPC and stable order key', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(invoke).mockResolvedValue({ printed: true });
    expect(await printOnThisPc(order, 'kitchen', 'k1')).toBe(true);
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({ branchId: 'b1', orderKey: 'k1', width: 48 }) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderReceiptPng).not.toHaveBeenCalled();
  });
});

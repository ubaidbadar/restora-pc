// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import useAuthStore from '../store/auth_store';
import sampleMe from '../test/sample_me';
import type Order from '../types/order';
import printOnThisPc from './print_on_this_pc';
import { prepareKitchenDocument, prepareReceiptDocument } from './receipt_document';
import { loadPrinterAssignments } from './desktop_print_connection';
// jsdom has no layout engine; the embedded document is tested separately in Chromium.
vi.mock('./receipt_document', () => ({ prepareKitchenDocument: vi.fn(), prepareReceiptDocument: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./desktop_print_connection', () => ({ desktopPrintScope: () => 'test-scope', loadPrinterAssignments: vi.fn(async () => []), listWindowsPrinters: async () => [{ name: 'Custom virtual printer', isDefault: true }] }));
vi.mock('./offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));
const order = { _id: 'k1', dailyToken: 'A-3', branchId: 'b1', type: 'takeaway', items: [{ itemId: 'm1', name: 'Karahi', qty: 1, price: 1400 }] } as unknown as Order;
describe('native printing', () => {
  const fetchMock = vi.fn();
  beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset(); vi.mocked(invoke).mockReset(); vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 58, printableWidthMm: 48, leftMm: 5 } : { printed: true }); vi.mocked(loadPrinterAssignments).mockResolvedValue([]); vi.mocked(prepareReceiptDocument).mockReset(); vi.mocked(prepareReceiptDocument).mockResolvedValue({ html: '<html>Receipt</html>', heightMm: 120 }); vi.mocked(prepareKitchenDocument).mockReset(); vi.mocked(prepareKitchenDocument).mockResolvedValue({ html: '<html>Kitchen</html>', heightMm: 120 }); useAuthStore.getState().setMe(sampleMe()); });
  afterEach(() => { vi.unstubAllGlobals(); delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__; });
  it('browser never contacts an old agent', async () => { expect(await printOnThisPc(order, 'kitchen', 'k1')).toBe(false); expect(fetchMock).not.toHaveBeenCalled(); expect(invoke).not.toHaveBeenCalled(); });
  it('uses assigned Windows printer and driver-reported width without manual paper settings', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(loadPrinterAssignments).mockResolvedValue([{ systemName: 'Custom virtual printer', label: 'Old label', prints: ['receipt'], categoryIds: [], present: true, width: 48, copies: 5 }]);
    expect(await printOnThisPc(order, 'receipt', 'r1')).toBe(true);
    expect(prepareReceiptDocument).toHaveBeenCalledWith(order, 32, expect.objectContaining({ restaurant: 'Test Grill', branch: 'Main' }), undefined, expect.objectContaining({ darkerText: true }));
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({
      printer: 'Custom virtual printer', width: 32, copies: 1, receiptDocument: { html: '<html>Receipt</html>', heightMm: 120 },
    }) });
  });
  it('uses the preview layout and paper width for a desktop sample receipt', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 80, printableWidthMm: 72, leftMm: 4 } : { printed: true });
    const header = { restaurant: 'Unsaved name', layout: 'professional' as const, showVerificationQr: true };
    expect(await printOnThisPc(order, 'receipt', undefined, undefined, { width: 48, header })).toBe(true);
    expect(prepareReceiptDocument).toHaveBeenCalledWith(order, 48, expect.objectContaining({
      restaurant: 'Unsaved name',
      layout: 'professional',
      showVerificationQr: true,
    }), undefined, expect.objectContaining({ darkerText: true }));
  });
  it('identifies completed destinations when only part of a print request succeeds', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    const printer = { systemName: 'Custom virtual printer', label: 'Counter', prints: ['receipt' as const], categoryIds: [], present: true, width: 48 as const, copies: 1 };
    vi.mocked(loadPrinterAssignments).mockResolvedValue([printer, { ...printer, systemName: 'Removed printer' }]);
    const report = vi.fn();
    expect(await printOnThisPc(order, 'receipt', 'partial', report)).toBe(false);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('Already submitted to Custom virtual printer.'));
    expect(report).toHaveBeenCalledWith(expect.stringContaining('Removed printer'));
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print')).toHaveLength(1);
  });
  it('does not send a broken receipt to the printer when artwork generation fails', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(prepareReceiptDocument).mockRejectedValueOnce(new Error('Rendering failed'));
    const report = vi.fn();
    expect(await printOnThisPc(order, 'receipt', 'r1', report)).toBe(false);
    expect(report).toHaveBeenCalledWith('Rendering failed');
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'native_print')).toBe(false);
  });
  it('stops before submission when the driver cannot report its paper', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockImplementation(async () => null);
    const report = vi.fn();
    expect(await printOnThisPc(order, 'receipt', 'missing-caps', report)).toBe(false);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('Windows paper settings'));
    expect(prepareReceiptDocument).not.toHaveBeenCalled();
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'native_print')).toBe(false);
  });
  it('routes a short kitchen ticket to the measured GDI path without a second HTML job', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 80, printableWidthMm: 71, leftMm: 4 } : { printed: true });
    const artwork = { printableMm: 71, heightMm: 35, png: [137, 80, 78, 71] };
    vi.mocked(prepareKitchenDocument).mockResolvedValueOnce(artwork);
    expect(await printOnThisPc(order, 'kitchen', 'short')).toBe(true);
    expect(prepareKitchenDocument).toHaveBeenCalledWith(expect.anything(), 48, 'standard', expect.objectContaining({ printableMm: 71 }));
    const jobs = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print');
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.[1]).toMatchObject({ request: { receiptDocument: artwork } });
  });
  it('reports the actual Windows submission error without retrying the print', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    vi.mocked(invoke).mockImplementation(async command => {
      if (command === 'native_printer_geometry') return { paperWidthMm: 80, printableWidthMm: 72, leftMm: 4 };
      throw new Error('Windows printer rejected the page');
    });
    const report = vi.fn();
    expect(await printOnThisPc(order, 'receipt', 'r2', report)).toBe(false);
    expect(report).toHaveBeenCalledWith('Windows printer rejected the page');
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'native_print')).toHaveLength(1);
  });
  it('native printing uses IPC and stable order key', async () => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', {value: true, configurable: true});
    expect(await printOnThisPc(order, 'kitchen', 'k1')).toBe(true);
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({ branchId: 'b1', orderKey: 'k1', width: 32 }) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prepareKitchenDocument).toHaveBeenCalledWith({ ...order, items: order.items }, 32, 'standard', expect.objectContaining({ darkerText: true }));
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({ receiptDocument: { html: '<html>Kitchen</html>', heightMm: 120 } }) });
    expect(prepareReceiptDocument).not.toHaveBeenCalled();
  });
});


describe('native kitchen layout', () => {
  beforeEach(() => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 58, printableWidthMm: 48, leftMm: 5 } : { printed: true });
    vi.mocked(loadPrinterAssignments).mockResolvedValue([]);
    vi.mocked(prepareKitchenDocument).mockReset();
    vi.mocked(prepareKitchenDocument).mockResolvedValue({ html: '<html>Kitchen</html>', heightMm: 120 });
    const me = sampleMe();
    me.workplace!.settings.kitchen = { layout: 'lite' };
    useAuthStore.getState().setMe(me);
  });
  afterEach(() => { delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__; });

  it('uses the restaurant-wide Lite kitchen layout for direct Windows printing', async () => {
    expect(await printOnThisPc(order, 'kitchen', 'lite-ticket')).toBe(true);
    expect(prepareKitchenDocument).toHaveBeenCalledWith({ ...order, items: order.items }, 32, 'lite', expect.objectContaining({ darkerText: true }));
  });
});


describe('unchanged kitchen context', () => {
  beforeEach(() => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 58, printableWidthMm: 48, leftMm: 5 } : { printed: true });
    vi.mocked(loadPrinterAssignments).mockResolvedValue([]);
    vi.mocked(prepareKitchenDocument).mockReset();
    vi.mocked(prepareKitchenDocument).mockResolvedValue({ html: '<html>Kitchen</html>', heightMm: 120 });
    const me = sampleMe();
    me.workplace!.settings.kitchen = { layout: 'standard' };
    useAuthStore.getState().setMe(me);
  });
  afterEach(() => { delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__; });

  it('does not send a slip when the selected station has only already-sent items', async () => {
    const unchanged = {
      ...order,
      items: [{ ...order.items[0]!, name: 'ALREADY SENT Karahi' }],
    };
    expect(await printOnThisPc(unchanged, 'kitchen', 'unchanged-only')).toBe(false);
    expect(prepareKitchenDocument).not.toHaveBeenCalled();
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'native_print')).toBe(false);
  });

  it('keeps already-sent items when the same station also has a changed dish', async () => {
    const changed = {
      ...order,
      items: [
        { ...order.items[0]!, name: 'NEW Mint Margarita' },
        { ...order.items[0]!, name: 'ALREADY SENT Karahi' },
      ],
    };
    expect(await printOnThisPc(changed, 'kitchen', 'with-context')).toBe(true);
    expect(prepareKitchenDocument).toHaveBeenCalledWith(changed, 32, 'standard', expect.objectContaining({ darkerText: true }));
  });
});


describe('kitchen preview print', () => {
  beforeEach(() => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockReset();
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printer_geometry' ? { paperWidthMm: 58, printableWidthMm: 48, leftMm: 5 } : { printed: true });
    vi.mocked(loadPrinterAssignments).mockResolvedValue([{
      systemName: 'Custom virtual printer',
      label: 'Kitchen',
      prints: ['kitchen'],
      categoryIds: ['a-category-that-sample-items-do-not-have'],
      present: true,
      width: 32,
      copies: 1,
    }]);
    vi.mocked(prepareKitchenDocument).mockReset();
    vi.mocked(prepareKitchenDocument).mockResolvedValue({ html: '<html>Kitchen</html>', heightMm: 120 });
  });
  afterEach(() => { delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__; });

  it('prints the selected unsaved layout and bypasses real-dish category matching for a sample ticket', async () => {
    const sample = { ...order, branchId: '' };
    expect(await printOnThisPc(sample, 'kitchen', 'sample-preview', undefined, {
      width: 32,
      kitchenLayout: 'lite',
      ignoreKitchenCategories: true,
    })).toBe(true);
    expect(prepareKitchenDocument).toHaveBeenCalledWith(sample, 32, 'lite', expect.objectContaining({ darkerText: true }));
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({
      orderKey: 'sample-preview',
      kind: 'kitchen',
      printer: 'Custom virtual printer',
    }) });
  });
});

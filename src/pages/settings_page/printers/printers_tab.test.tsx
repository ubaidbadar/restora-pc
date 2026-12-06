// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import PrintersTab from './printers_tab';
import { getLocalPrinter, getLocalPrintOptions, getPrinterModes } from '../../../utils/printer_mode';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../../../hooks/useWorkplace', () => ({ default: () => ({ branch: { _id: 'branch1' } }) }));
vi.mock('@shared/can', () => ({ default: () => true }));
vi.mock('../../../hooks/useGet', () => ({ default: () => ({}) }));
vi.mock('./agents_card', () => ({ default: () => null }));
vi.mock('../../../utils/desktop_print_connection', () => ({
  desktopPrintScope: () => 'test-scope',
  loadDesktopConnection: vi.fn(async () => undefined),
  connectDesktopPrinting: vi.fn(),
}));
vi.mock('../../../utils/toast', () => ({ default: { error: vi.fn(), info: vi.fn() } }));

const custom = { name: 'Custom virtual printer', isDefault: true };
const thermal = { name: 'Kitchen thermal', isDefault: false };
async function settle() {
  await act(async () => { await Promise.resolve(); });
}
describe('native Windows printer settings', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(invoke).mockImplementation(async command => command === 'native_printers' ? [custom, thermal] : { printed: true });
  });
  afterEach(() => {
    cleanup();
    delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
  });

  it('lists native printers and saves independent destinations, modes, width and copies across remount', async () => {
    const view = render(<PrintersTab />);
    await settle();
    expect(screen.getByText('2 installed printers')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Receipt printer' }), { target: { value: custom.name } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Kitchen printer' }), { target: { value: thermal.name } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Printing method for Kitchen thermal' }), { target: { value: 'raw' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'receipt paper width' }), { target: { value: '32' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'receipt copies' }), { target: { value: '2' } });
    expect(getLocalPrinter('receipt')).toBe(custom.name);
    expect(getLocalPrinter('kitchen')).toBe(thermal.name);
    expect(getPrinterModes()[thermal.name]).toBe('raw');
    expect(getLocalPrintOptions('receipt')).toEqual({ width: 32, copies: 2 });
    view.unmount();
    render(<PrintersTab />);
    await settle();
    expect((screen.getByRole('combobox', { name: 'Receipt printer' }) as HTMLSelectElement).value).toBe(custom.name);
    expect((screen.getByRole('combobox', { name: 'receipt copies' }) as HTMLSelectElement).value).toBe('2');
  });

  it('retains missing printer preferences, handles failed discovery and recovers on refresh', async () => {
    render(<PrintersTab />);
    await settle();
    fireEvent.change(screen.getByRole('combobox', { name: 'Receipt printer' }), { target: { value: custom.name } });
    vi.mocked(invoke).mockRejectedValueOnce(new Error('Spooler unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh printers' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Showing the last known list');
    vi.mocked(invoke).mockResolvedValueOnce([thermal]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh printers' }));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('option', { name: custom.name + ' (not installed)' })).toBeTruthy();
    expect(getLocalPrinter('receipt')).toBe(custom.name);
  });

  it('sends a test slip only to the selected named printer without creating a sale', async () => {
    render(<PrintersTab />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Test print' })[0]!);
    await settle();
    expect(invoke).toHaveBeenCalledWith('native_print', { request: expect.objectContaining({
      printer: custom.name, kind: 'receipt', copies: 1, order: expect.objectContaining({ dailyToken: 'TEST', total: 0 }),
    }) });
  });
});

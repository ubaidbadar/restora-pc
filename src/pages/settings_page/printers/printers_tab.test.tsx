// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PrintersTab from './printers_tab';
import { loadPrinterCalibration } from '../../../utils/printer_calibration';
import { listWindowsPrinters, loadPrinterAssignments, savePrinterAssignment } from '../../../utils/desktop_print_connection';

vi.mock('../../../hooks/useWorkplace', () => ({ default: () => ({ branch: { _id: 'branch1' } }) }));
vi.mock('@shared/can', () => ({ default: () => true }));
vi.mock('../../../hooks/useGet', () => ({ default: () => ({ data: { categories: [{ _id: 'food', name: 'Food' }] } }) }));
vi.mock('./agents_card', () => ({ default: () => <p>Remote printers</p> }));
vi.mock('../../../utils/desktop_print_connection', () => ({
  desktopPrintScope: () => 'test-scope',
  listWindowsPrinters: vi.fn(),
  loadPrinterAssignments: vi.fn(),
  savePrinterAssignment: vi.fn(),
}));
vi.mock('../../../utils/toast', () => ({ default: { success: vi.fn() } }));
vi.mock('../../../components/form_drawer', () => ({ default: ({ title, onSave }: { title: string; onSave: (values: unknown) => Promise<void> }) =>
  <button onClick={() => void onSave({ label: 'Counter', width: '32', prints: ['receipt'], categoryIds: [], calibration: { margins: { top: 1, right: 3, bottom: 2, left: 0 }, darkerText: true } })}>Configure {title}</button>,
}));
const custom = { name: 'Custom virtual printer', isDefault: true };
const thermal = { name: 'Kitchen thermal', isDefault: false };
async function settle() {
  await act(async () => { await Promise.resolve(); });
}
describe('native Windows printer settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    vi.mocked(listWindowsPrinters).mockResolvedValue([custom, thermal]);
    vi.mocked(loadPrinterAssignments).mockResolvedValue([]);
    vi.mocked(savePrinterAssignment).mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
  });
  it('lists each installed printer once and saves its display name and roll size', async () => {
    render(<PrintersTab />);
    await settle();
    expect(screen.getAllByText(custom.name)).toHaveLength(1);
    expect(screen.getByText(thermal.name)).toBeTruthy();
    expect(screen.getByText('Windows default')).toBeTruthy();
    expect(screen.queryByText('Remote printers')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/paper width|RAW ESC|connect desktop|remove printer/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Configure ' + custom.name }));
    await settle();
    expect(savePrinterAssignment).toHaveBeenCalledWith('test-scope', custom.name, { label: 'Counter', width: 32, prints: ['receipt'], categoryIds: [], calibration: { margins: { top: 1, right: 3, bottom: 2, left: 0 }, darkerText: true } });
    expect(loadPrinterCalibration('test-scope', custom.name)).toEqual({ margins: { top: 1, right: 3, bottom: 2, left: 0 }, darkerText: true });
    expect(loadPrinterCalibration('test-scope', thermal.name)).not.toHaveProperty('margins');
  });
  it('refreshes Windows inventory, removes only missing rows and recovers after discovery errors', async () => {
    render(<PrintersTab />);
    await settle();
    vi.mocked(listWindowsPrinters).mockRejectedValueOnce(new Error('Spooler unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await settle();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Configure ' + custom.name })).toBeNull();
    vi.mocked(listWindowsPrinters).mockResolvedValue([thermal]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(custom.name)).toBeNull();
    expect(screen.getByText(thermal.name)).toBeTruthy();
  });
  it('says what the default printer takes, and lets a printer gone from Windows be removed', async () => {
    const gone = { systemName: 'Old thermal', label: 'Old', prints: ['receipt' as const], categoryIds: [], present: false, width: 48 as const, copies: 1 };
    vi.mocked(loadPrinterAssignments).mockResolvedValueOnce([gone]);
    render(<PrintersTab />);
    await settle();
    expect(screen.getByText('Kitchen slips (as default)')).toBeTruthy();
    expect(screen.getByText('Not in Windows')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await settle();
    expect(savePrinterAssignment).toHaveBeenCalledWith('test-scope', gone.systemName, { prints: [], categoryIds: [] });
    expect(screen.queryByText(gone.systemName)).toBeNull();
    expect(screen.getByText('Customer receipts (as default) · Kitchen slips (as default)')).toBeTruthy();
  });
});

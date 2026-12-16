// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import Form from '../../../ui/form';
import { printerCalibrationSchema } from '../../../utils/printer_calibration';
import { fitMargins } from '../../../utils/receipt_calibration';
import PrinterFields from './printer_fields';
import printerSchema from './printer_schema';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

function renderPrinter(prints = ['receipt', 'kitchen']) {
  const save = vi.fn();
  render(<Form noValidate schema={printerSchema.extend({ calibration: printerCalibrationSchema })}
    defaultValues={{ label: 'Counter', width: 48, prints, categoryIds: [], calibration: { darkerText: false } }}
    onSubmit={({ data }) => save(data)}
    component={props => <>
      <PrinterFields categories={[
        { _id: 'drinks', name: 'Drinks', sortOrder: 0 },
        { _id: 'karahi', name: 'Karahi', sortOrder: 1 },
        { _id: 'bbq', name: 'BBQ', sortOrder: 2 },
      ]} destination={{ scope: 'branch', printer: 'Counter' }} {...props} />
      <button type="submit">Save</button>
    </>} />);

  return save;
}

it('keeps margins visible, resets them from the heading, and protects amounts on a narrower Windows head', async () => {
  vi.mocked(invoke).mockResolvedValue({ paperWidthMm: 58, printableWidthMm: 44, leftMm: 5 });
  const save = renderPrinter();
  await screen.findByTitle('Invoice preview');
  expect(screen.getByText('Print margins')).toBeTruthy();
  expect(screen.queryByText('Extra margins')).toBeNull();
  expect(screen.queryByText('Automatic')).toBeNull();
  expect(screen.queryByText(/mm for text/)).toBeNull();

  const reset = screen.getByRole('button', { name: 'Reset margins' });
  expect(reset.parentElement?.textContent).toContain('Print margins');
  expect(reset.hasAttribute('disabled')).toBe(true);

  const categories = screen.getByRole('group', { name: 'Only these categories' });
  expect(categories.querySelector('.grid-cols-2.gap-x-3')).toBeTruthy();
  for (const heading of ['Use this printer for', 'Only these categories', 'Paper width', 'Print margins']) {
    expect(screen.getAllByText(heading).some(element => element.classList.contains('text-heading'))).toBe(true);
  }
  expect(reset.classList.contains('pe-0!')).toBe(true);
  expect(screen.getByRole('checkbox', { name: 'Drinks' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Karahi' })).toBeTruthy();
  expect(screen.getByText('Kitchen slips only. Leave all unchecked to print every dish.')).toBeTruthy();

  for (const side of ['Left', 'Right']) {
    fireEvent.change(screen.getByLabelText(side + ' (mm)'), { target: { value: '8' } });
  }
  expect(reset.hasAttribute('disabled')).toBe(false);
  expect(screen.getByRole('status').textContent).toContain('Side margins are reduced');

  fireEvent.click(reset);
  expect((screen.getByLabelText('Left (mm)') as HTMLInputElement).value).toBe('0');
  expect((screen.getByLabelText('Right (mm)') as HTMLInputElement).value).toBe('0');

  for (const side of ['Left', 'Right']) {
    fireEvent.change(screen.getByLabelText(side + ' (mm)'), { target: { value: '8' } });
  }
  expect(screen.getByRole('status').textContent).toContain('Side margins are reduced');

  fireEvent.click(screen.getByText('Save'));
  const margins = { top: 0, bottom: 0, left: 8, right: 8 };
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ calibration: { darkerText: false, margins } })));
  expect(fitMargins(margins, 44)).toEqual({ ...margins, left: 6, right: 6 });
  expect(fitMargins(margins, 72)).toEqual(margins);
});

it('previews the exact Windows queue with live calibration without submitting a job', async () => {
  vi.stubGlobal('__RESTORA_DESKTOP__', true);
  vi.mocked(invoke).mockResolvedValue({ paperWidthMm: 58, printableWidthMm: 44, leftMm: 5 });
  const save = renderPrinter(['kitchen']);
  const kitchen = await screen.findByTitle('Kitchen slip preview');
  expect(kitchen.getAttribute('srcdoc')).toContain('padding-inline:5mm 9mm');
  expect(kitchen.style.width).toBe('58mm');
  fireEvent.click(screen.getByRole('radio', { name: 'Customer' }));
  const html = () => screen.getByTitle('Invoice preview').getAttribute('srcdoc');
  expect(html()).toContain('padding-inline:5mm 9mm');
  fireEvent.change(screen.getByLabelText('Left (mm)'), { target: { value: '3' } });
  expect(html()).toContain('padding:0mm 0mm 0mm 3mm');
  fireEvent.click(screen.getByLabelText('Darker text for thermal printing'));
  expect(html()).toContain('font-weight:600 !important');
  fireEvent.change(screen.getByLabelText('Left (mm)'), { target: { value: '12' } });
  expect(screen.queryByTitle('Invoice preview')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Reset margins' }));
  expect(html()).toContain('padding:0mm 0mm 0mm 0mm');
  expect(invoke).toHaveBeenCalledExactlyOnceWith('native_printer_geometry', { printer: 'Counter', heightMm: undefined });
  expect(save).not.toHaveBeenCalled();
});

it.each([null, { paperWidthMm: 210, printableWidthMm: 200, leftMm: 5 }])('uses the chosen sample width for missing or sheet geometry %j', async geometry => {
  vi.mocked(invoke).mockResolvedValue(geometry);
  renderPrinter();
  const preview = await screen.findByTitle('Invoice preview');
  expect(preview.style.width).toBe('80mm');
  expect(Boolean(screen.queryByText(/Windows paper settings unavailable/))).toBe(!geometry);
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  expect(screen.getByTitle('Invoice preview').style.width).toBe('58mm');
});

it('previews and saves negative top spacing only within the supported range and resets it', async () => {
  vi.mocked(invoke).mockResolvedValue({ paperWidthMm: 80, printableWidthMm: 72, leftMm: 4 });
  const save = renderPrinter();
  await screen.findByTitle('Invoice preview');
  const top = screen.getByLabelText('Top (mm)');
  expect(top.getAttribute('min')).toBe('-6');
  expect(screen.getByLabelText('Left (mm)').getAttribute('min')).toBe('0');
  fireEvent.change(top, { target: { value: '-6.1' } });
  expect(screen.queryByTitle('Invoice preview')).toBeNull();
  fireEvent.change(top, { target: { value: '-1.5' } });
  expect(screen.getByTitle('Invoice preview').getAttribute('srcdoc')).toContain('3.5mm + -1.5mm');
  fireEvent.click(screen.getByRole('radio', { name: 'Kitchen' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('3mm + -1.5mm');
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({
    calibration: { darkerText: false, margins: { top: -1.5, bottom: 0, left: 0, right: 0 } },
  })));
  fireEvent.click(screen.getByRole('button', { name: 'Reset margins' }));
  expect((top as HTMLInputElement).value).toBe('0');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).not.toContain('3mm + -1.5mm');
});

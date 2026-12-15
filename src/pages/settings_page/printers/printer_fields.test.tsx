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
afterEach(() => { cleanup(); localStorage.clear(); });

it('keeps margins visible, resets them from the heading, and protects amounts on a narrower Windows head', async () => {
  vi.mocked(invoke).mockResolvedValue({ paperWidthMm: 58, printableWidthMm: 44, leftMm: 5 });
  const save = vi.fn();
  render(<Form noValidate schema={printerSchema.extend({ calibration: printerCalibrationSchema })}
    defaultValues={{ label: 'Counter', width: 48, prints: ['receipt', 'kitchen'], categoryIds: [], calibration: { darkerText: false } }}
    onSubmit={({ data }) => save(data)}
    component={props => <>
      <PrinterFields categories={[
        { _id: 'drinks', name: 'Drinks' },
        { _id: 'karahi', name: 'Karahi' },
        { _id: 'bbq', name: 'BBQ' },
      ]} destination={{ scope: 'branch', printer: 'Counter' }} {...props} />
      <button type="submit">Save</button>
    </>} />);

  expect(screen.getByText('Print margins')).toBeTruthy();
  expect(screen.queryByText('Extra margins')).toBeNull();
  expect(screen.queryByText('Automatic')).toBeNull();
  expect(screen.queryByText(/mm for text/)).toBeNull();

  const reset = screen.getByRole('button', { name: 'Reset margins' });
  expect(reset.parentElement?.textContent).toContain('Print margins');
  expect(reset).toBeDisabled();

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
  expect(reset).not.toBeDisabled();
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

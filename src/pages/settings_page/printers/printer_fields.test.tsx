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

it('shows the detected text width and protects amounts on a narrower Windows head', async () => {
  vi.mocked(invoke).mockResolvedValue({ paperWidthMm: 58, printableWidthMm: 44, leftMm: 5 });
  const save = vi.fn();
  render(<Form noValidate schema={printerSchema.extend({ calibration: printerCalibrationSchema })}
    defaultValues={{ label: 'Counter', width: 48, prints: ['receipt'], categoryIds: [], calibration: { darkerText: false } }}
    onSubmit={({ data }) => save(data)}
    component={props => <>
      <PrinterFields categories={[]} destination={{ scope: 'branch', printer: 'Counter' }} {...props} />
      <button type="submit">Save</button>
    </>} />);
  fireEvent.click(screen.getByText('Extra margins'));
  expect(await screen.findByText('44 mm for text')).toBeTruthy();
  for (const side of ['Left', 'Right']) {
    fireEvent.change(screen.getByLabelText(side + ' (mm)'), { target: { value: '8' } });
  }
  expect(screen.getByText('32 mm for text')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Side margins are reduced');
  fireEvent.click(screen.getByText('Save'));
  const margins = { top: 0, bottom: 0, left: 8, right: 8 };
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ calibration: { darkerText: false, margins } })));
  expect(fitMargins(margins, 44)).toEqual({ ...margins, left: 6, right: 6 });
  expect(fitMargins(margins, 72)).toEqual(margins);
});

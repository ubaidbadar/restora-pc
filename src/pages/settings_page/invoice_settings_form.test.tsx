// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import InvoiceSettingsForm from './invoice_settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn() } }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('previews and saves invoice settings independently, retaining edits after a failed save', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const saved = { ...settings, receipt: { ...settings.receipt, ntn: '1234567', footer: 'Visit again' } };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce({ data: saved });
  render(<InvoiceSettingsForm settings={settings} onSaved={onSaved} />);

  expect(screen.getByRole('textbox', { name: 'NTN' })).toBeTruthy();
  expect(screen.getByLabelText('Closing line')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Restaurant name' })).toBeNull();
  expect(screen.queryByTitle('Kitchen slip preview')).toBeNull();

  fireEvent.change(screen.getByRole('textbox', { name: 'NTN' }), { target: { value: '1234567' } });
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'Visit again' } });
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Sample payment' }), { target: { value: 'bank' } });

  const html = screen.getByTitle('Invoice preview').getAttribute('srcdoc')!;
  expect(html).toContain('Test Grill');
  expect(html).toContain('Visit again');
  expect(html).toContain('professional narrow');
  expect(html).toContain('Tax (5%)');

  const save = screen.getByRole('button', { name: 'Save changes' });
  fireEvent.click(save);
  await screen.findByRole('alert');
  expect(screen.getByDisplayValue('1234567')).toBeTruthy();
  expect(screen.getByDisplayValue('Visit again')).toBeTruthy();

  fireEvent.click(save);
  await waitFor(() => expect(api.patch).toHaveBeenLastCalledWith('/settings', { receipt: { ntn: '1234567', footer: 'Visit again' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
});

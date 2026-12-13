// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import SettingsForm from './settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn() } }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

const panelRadio = (name: string) => within(screen.getByRole('group', { name: 'Restaurant settings' })).getByRole<HTMLInputElement>('radio', { name });
const panel = (name: string) => fireEvent.click(panelRadio(name));

it('previews restaurant and invoice edits and keeps them available after a failed save', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce({ data: settings });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={onSaved} />);
  expect(screen.getByRole('button', { name: 'Print sample' }).getAttribute('type')).toBe('button');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Discard' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Save changes' }).closest('section')?.contains(screen.getByRole('heading', { name: 'Restaurant details' }))).toBe(true);
  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: 'Updated Grill' } });
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'Visit again' } });
  panel('Invoice');
  const save = screen.getByRole('button', { name: 'Save changes' });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Discard' }).disabled).toBe(false);
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  expect(api.patch).not.toHaveBeenCalled();
  expect(localStorage.getItem('restora-receipt-layout')).toBeNull();
  const html = screen.getByTitle('Receipt preview').getAttribute('srcdoc');
  expect(html).toContain('Updated Grill');
  expect(html).toContain('Visit again');
  expect(html).toContain('professional narrow');
  fireEvent.click(screen.getByRole('radio', { name: 'Details' }));
  expect(screen.getByRole('status').textContent).toBe('Unsaved changes');
  fireEvent.click(save);
  await screen.findByRole('alert');
  expect(screen.getByDisplayValue('Updated Grill')).toBeTruthy();
  expect(screen.getByDisplayValue('Visit again')).toBeTruthy();
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(settings));
  expect(api.patch).toHaveBeenLastCalledWith('/settings', { restaurantName: 'Updated Grill', receipt: { footer: 'Visit again' } });
  expect(localStorage.getItem('restora-receipt-layout')).toBe('professional');
  expect(localStorage.getItem('restora-browser-paper-width')).toBe('58');
});


it('previews and saves the selected kitchen layout with the restaurant settings', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockResolvedValue({ data: { ...settings, kitchen: { layout: 'lite' } } });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={onSaved} />);
  expect(screen.queryByRole('group', { name: 'Kitchen slip style' })).toBeNull();

  panel('Kitchen');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="standard new');
  expect(within(screen.getByRole('group', { name: 'Kitchen slip style' })).getByRole('radio', { name: 'Light' })).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite new');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="header-top"');

  fireEvent.change(screen.getByRole('combobox', { name: 'Sample ticket' }), { target: { value: 'updated' } });
  expect(new DOMParser().parseFromString(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')!, 'text/html').querySelector('.diff-tag--mod')?.textContent).toBe('2→3');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite updated');
  fireEvent.change(screen.getByRole('combobox', { name: 'Sample ticket' }), { target: { value: 'cancelled' } });
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite cancelled');
  fireEvent.click(screen.getByRole('radio', { name: 'Standard' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="standard cancelled');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { kitchen: { layout: 'lite' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});

it('keeps independent samples and discards all unsaved print preferences', () => {
  render(<SettingsForm section="restaurant" settings={{ ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' }} onSaved={vi.fn()} />);
  const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
  const checked = (name: string) => expect(screen.getByRole<HTMLInputElement>('radio', { name }).checked).toBe(true);
  panel('Invoice');
  choose('58 mm');
  choose('Professional');
  panel('Kitchen');
  checked('80 mm');
  fireEvent.change(screen.getByRole('combobox', { name: 'Sample ticket' }), { target: { value: 'updated' } });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(false);
  expect(localStorage.getItem('restora-receipt-layout')).toBeNull();
  choose('Light');
  panel('Invoice');
  checked('58 mm');
  checked('Professional');
  panel('Kitchen');
  checked('Light');
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(panelRadio('Kitchen').checked).toBe(true);
  checked('Standard');
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sample ticket' }).value).toBe('updated');
  checked('80 mm');
  panel('Invoice');
  checked('80 mm');
  checked('Light');
  expect(api.patch).not.toHaveBeenCalled();
});

it('returns to details when saving from a preview with an invalid name', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: '' } });
  panel('Kitchen');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(panelRadio('Details').checked).toBe(true));
  expect(api.patch).not.toHaveBeenCalled();
});

it('saves QR verification and local print preferences only when submitted', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill', receipt: { showVerificationQr: false } };
  vi.mocked(api.patch).mockResolvedValue({ data: settings });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} />);
  panel('Invoice');
  fireEvent.click(screen.getByRole('switch', { name: 'Invoice verification QR' }));
  expect(api.patch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { receipt: { showVerificationQr: true } }));
});

it('uses the desktop dropdown and saves device defaults without a settings request', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} />);
  const kind = screen.getByRole('combobox', { name: 'Print preview type' });
  fireEvent.change(kind, { target: { value: 'kitchen' } });
  expect(screen.getByTitle('Kitchen slip preview')).toBeTruthy();
  fireEvent.change(kind, { target: { value: 'invoice' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  expect(localStorage.getItem('restora-receipt-layout')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(localStorage.getItem('restora-receipt-layout')).toBe('professional'));
  expect(api.patch).not.toHaveBeenCalled();
});

it('supports separate desktop invoice settings without saving restaurant or kitchen fields', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  vi.mocked(api.patch).mockResolvedValue({ data: settings });
  render(<SettingsForm section="invoices" settings={settings} onSaved={vi.fn()} separateInvoices />);
  expect(screen.queryByRole('textbox', { name: 'Restaurant name' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Print preview type' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'See you again' } });
  panel('Invoice');
  fireEvent.click(screen.getByRole('switch', { name: 'Invoice verification QR' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { receipt: { footer: 'See you again', showVerificationQr: true } }));
});

it('keeps desktop restaurant details and kitchen settings separate from invoices', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  vi.mocked(api.patch).mockResolvedValue({ data: settings });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} separateInvoices />);
  expect(screen.queryByLabelText('Closing line')).toBeNull();
  expect(screen.queryByRole('radio', { name: 'Invoice' })).toBeNull();
  panel('Kitchen');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { kitchen: { layout: 'lite' } }));
});

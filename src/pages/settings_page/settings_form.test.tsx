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
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: 'Updated Grill' } });
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'Visit again' } });
  panel('Invoice');
  const save = screen.getByRole('button', { name: 'Save changes' });
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  expect(api.patch).not.toHaveBeenCalled();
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

  fireEvent.click(screen.getByRole('radio', { name: 'Updated' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('2→3');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite updated');
  fireEvent.click(screen.getByRole('radio', { name: 'Cancelled' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite cancelled');
  fireEvent.click(screen.getByRole('radio', { name: 'Standard' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="standard cancelled');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { kitchen: { layout: 'lite' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});

it('keeps independent samples and discards only the edits to restaurant settings', () => {
  render(<SettingsForm section="restaurant" settings={{ ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' }} onSaved={vi.fn()} />);
  const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
  const checked = (name: string) => expect(screen.getByRole<HTMLInputElement>('radio', { name }).checked).toBe(true);
  panel('Invoice');
  choose('58 mm');
  choose('Professional');
  panel('Kitchen');
  checked('80 mm');
  choose('Updated');
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  choose('Light');
  panel('Invoice');
  checked('58 mm');
  checked('Professional');
  panel('Kitchen');
  checked('Light');
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(panelRadio('Kitchen').checked).toBe(true);
  checked('Standard');
  checked('Updated');
  checked('80 mm');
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

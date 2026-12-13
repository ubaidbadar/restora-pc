// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import SettingsForm from './settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn() } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('previews restaurant and invoice edits and keeps them available after a failed save', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce({ data: settings });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={onSaved} />);
  expect(screen.getByRole('button', { name: 'Print sample' }).getAttribute('type')).toBe('button');
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' });
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: 'Updated Grill' } });
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'Visit again' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Print preview' }));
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
  expect(screen.queryByRole('radio', { name: 'Light' })).toBeNull();
  expect(screen.queryByText('Kitchen slip style')).toBeNull();

  fireEvent.click(screen.getByRole('radio', { name: 'Print preview' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Kitchen' }));
  expect(screen.getByText('Kitchen slip style')).toBeTruthy();
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="standard new');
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
  fireEvent.click(screen.getByRole('radio', { name: 'Details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { kitchen: { layout: 'lite' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});

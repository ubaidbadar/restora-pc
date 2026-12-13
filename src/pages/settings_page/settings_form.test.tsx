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

it('saves restaurant and kitchen settings without changing invoice settings', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const saved = { ...settings, restaurantName: 'Updated Grill', kitchen: { layout: 'lite' as const } };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockResolvedValue({ data: saved });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={onSaved} />);

  expect(screen.getByRole('textbox', { name: 'Restaurant name' })).toBeTruthy();
  expect(screen.queryByLabelText('Closing line')).toBeNull();
  expect(screen.queryByRole('switch', { name: 'Invoice verification QR' })).toBeNull();
  expect(screen.queryByTitle('Invoice preview')).toBeNull();

  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: 'Updated Grill' } });
  panel('Kitchen');
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="standard new');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite new');

  const save = screen.getByRole('button', { name: 'Save changes' });
  fireEvent.click(save);
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { restaurantName: 'Updated Grill', kitchen: { layout: 'lite' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
});

it('keeps kitchen sample controls separate from saved kitchen settings', () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} />);

  panel('Kitchen');
  fireEvent.click(screen.getByRole('radio', { name: 'Updated' }));
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')).toContain('class="lite updated');
  expect(screen.getByRole<HTMLInputElement>('radio', { name: '58 mm' }).checked).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Standard' }).checked).toBe(true);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Updated' }).checked).toBe(true);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: '58 mm' }).checked).toBe(true);
  expect(api.patch).not.toHaveBeenCalled();
});

it('returns to restaurant details when saving an invalid name from the kitchen preview', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  render(<SettingsForm section="restaurant" settings={settings} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: '' } });
  panel('Kitchen');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(panelRadio('Details').checked).toBe(true));
  expect(api.patch).not.toHaveBeenCalled();
});

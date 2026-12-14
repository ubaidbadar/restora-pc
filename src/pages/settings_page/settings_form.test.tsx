// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import SettingsForm from './settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn() } }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('saves restaurant details without changing invoice or kitchen settings', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const saved = { ...settings, restaurantName: 'Updated Grill' };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockResolvedValue({ data: saved });
  render(<SettingsForm section="restaurant" settings={settings} onSaved={onSaved} />);
  const card = screen.getByRole('button', { name: 'Save changes' }).closest('section')!;
  const cardTitle = card.querySelector('h2')!;
  expect(cardTitle.textContent).toBe('Restaurant details');
  expect(cardTitle.className).toContain('hidden lg:block');
  expect(card.querySelector('p')?.textContent).toContain('Manage the name and logo');
  expect(card.className).toContain('max-w-3xl');
  expect(card.className).not.toContain('max-w-full');

  expect(screen.getByRole('textbox', { name: 'Restaurant name' })).toBeTruthy();
  expect(screen.queryByLabelText('NTN')).toBeNull();
  expect(screen.queryByLabelText('Closing line')).toBeNull();
  expect(screen.queryByRole('switch', { name: 'Invoice verification QR' })).toBeNull();
  expect(screen.queryByTitle('Invoice preview')).toBeNull();
  expect(screen.queryByTitle('Kitchen slip preview')).toBeNull();
  expect(screen.getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);
  expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();

  fireEvent.change(screen.getByRole('textbox', { name: 'Restaurant name' }), { target: { value: 'Updated Grill' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { restaurantName: 'Updated Grill' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
});

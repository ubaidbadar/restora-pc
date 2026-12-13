// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import printSampleKitchen from '../../utils/print_sample_kitchen';
import KitchenSettingsForm from './kitchen_settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../utils/print_sample_kitchen', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('previews all kitchen ticket states and saves only the kitchen layout', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill' };
  const saved = { ...settings, kitchen: { layout: 'lite' as const } };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockResolvedValue({ data: saved });
  render(<KitchenSettingsForm settings={settings} onSaved={onSaved} />);
  const card = screen.getByRole('heading', { name: 'Kitchen settings' }).closest('section')!;
  const preview = screen.getByRole('region', { name: 'Kitchen slip preview' });
  const settingsColumn = screen.getByRole('radio', { name: 'Light' }).closest('div.order-1')!;
  expect(card.className).toContain('max-w-3xl');
  expect(card.className).not.toContain('max-w-full');
  expect(preview.parentElement!.className).toContain('@min-[44rem]/kitchen:order-1');
  expect(settingsColumn.className).toContain('@min-[44rem]/kitchen:order-2');
  expect(screen.queryByRole('heading', { name: 'Kitchen slip design' })).toBeNull();
  expect(screen.queryByText('This style is used for kitchen tickets across all branches.')).toBeNull();
  expect(screen.getByRole('combobox', { name: 'Sample ticket' }).closest('[aria-label="Kitchen slip preview"]')).toBeNull();

  const html = () => screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')!;
  expect(html()).toContain('class="standard new');
  expect(screen.getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);
  expect(screen.queryByRole('switch', { name: 'Invoice verification QR' })).toBeNull();

  const ticket = screen.getByRole('combobox', { name: 'Sample ticket' });
  fireEvent.change(ticket, { target: { value: 'updated' } });
  expect(html()).toContain('class="standard updated');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(html()).toContain('class="lite updated');
  fireEvent.change(ticket, { target: { value: 'cancelled' } });
  expect(html()).toContain('class="lite cancelled');

  const save = screen.getByRole('button', { name: 'Save changes' });
  const footer = save.closest('footer')!;
  expect(within(footer).getByRole('button', { name: 'Print sample' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();

  fireEvent.click(within(footer).getByRole('button', { name: 'Print sample' }));
  await waitFor(() => expect(printSampleKitchen).toHaveBeenCalledWith(expect.objectContaining({
    layout: 'lite',
    order: expect.objectContaining({ dailyToken: 'SAMPLE CANCELLED' }),
  })));

  fireEvent.click(save);
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', { kitchen: { layout: 'lite' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
});

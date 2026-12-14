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
  const card = screen.getByRole('button', { name: 'Save changes' }).closest('section')!;
  const cardTitle = card.querySelector('h2')!;
  expect(cardTitle.textContent).toBe('Kitchen Receipt');
  expect(cardTitle.className).toContain('hidden lg:block');
  expect(card.querySelector('p')?.textContent).toContain('Choose the kitchen receipt style');
  const preview = screen.getByRole('region', { name: 'Kitchen slip preview' });
  const previewColumn = preview.parentElement!;
  const settingsColumn = previewColumn.previousElementSibling!;
  const mobileViewTabs = screen.getByRole('group', { name: 'Kitchen receipt view' });
  expect(card.querySelector('header')?.contains(mobileViewTabs)).toBe(true);
  expect(card.querySelector('p')?.className).toContain('hidden');
  expect(settingsColumn.className).toContain('block');
  expect(previewColumn.className).toContain('hidden');
  fireEvent.click(within(mobileViewTabs).getByRole('radio', { name: 'Preview' }));
  expect(settingsColumn.className).toContain('hidden');
  expect(previewColumn.className).toContain('block');
  fireEvent.click(within(mobileViewTabs).getByRole('radio', { name: 'Edit' }));
  expect(settingsColumn.className).toContain('block');
  expect(previewColumn.className).toContain('hidden');
  expect(card.className).toContain('max-w-3xl');
  expect(card.className).not.toContain('max-w-full');
  expect(previewColumn.parentElement!.className).toContain('@min-[40rem]/kitchen:grid-cols-');
  expect(settingsColumn.contains(screen.getByRole('radio', { name: 'Light' }))).toBe(true);
  expect(preview.querySelector('header')).toBeNull();
  expect(preview.className).not.toContain('shadow-card');
  expect(screen.queryByRole('heading', { name: 'Kitchen slip preview' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Kitchen slip design' })).toBeNull();
  expect(screen.queryByText('This style is used for kitchen tickets across all branches.')).toBeNull();
  const ticketTabs = screen.getByRole('group', { name: 'Sample ticket' });
  expect(within(ticketTabs).getAllByRole('radio')).toHaveLength(3);
  expect(screen.queryByRole('combobox', { name: 'Sample ticket' })).toBeNull();
  expect((within(ticketTabs).getByRole('radio', { name: 'New' }) as HTMLInputElement).checked).toBe(true);

  const html = () => screen.getByTitle('Kitchen slip preview').getAttribute('srcdoc')!;
  expect(html()).toContain('class="standard new');
  expect(screen.getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);
  expect(screen.queryByRole('switch', { name: 'Invoice verification QR' })).toBeNull();

  fireEvent.click(within(ticketTabs).getByRole('radio', { name: 'Updated' }));
  expect(html()).toContain('class="standard updated');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(html()).toContain('class="lite updated');
  fireEvent.click(within(ticketTabs).getByRole('radio', { name: 'Cancelled' }));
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

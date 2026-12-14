// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../../config/api';
import sampleMe from '../../test/sample_me';
import printSampleReceipt from '../../utils/print_sample_receipt';
import InvoiceSettingsForm from './invoice_settings_form';

vi.mock('../../config/api', () => ({ default: { patch: vi.fn() } }));
vi.mock('../../utils/print_sample_receipt', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('../../components/leave_guard', () => ({ default: () => null }));
vi.mock('../../utils/toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('keeps QR settings inside the invoice section and previews unsaved invoice changes', async () => {
  const settings = { ...sampleMe().workplace!.settings, restaurantName: 'Test Grill', logo: '' };
  const saved = {
    ...settings,
    receipt: { ...settings.receipt, ntn: '1234567', footer: 'Visit again', showVerificationQr: true },
  };
  const onSaved = vi.fn();
  vi.mocked(api.patch).mockRejectedValueOnce(new Error('Save failed')).mockResolvedValueOnce({ data: saved });
  const { unmount } = render(<InvoiceSettingsForm settings={settings} onSaved={onSaved} />);
  const card = screen.getByRole('button', { name: 'Save changes' }).closest('section')!;
  const cardTitle = card.querySelector('h2')!;
  expect(cardTitle.textContent).toBe('Customer Receipt');
  expect(cardTitle.className).toContain('hidden lg:block');
  expect(card.querySelector('p')?.textContent).toContain('Choose what appears on customer receipts');
  const preview = screen.getByRole('region', { name: 'Invoice preview' });
  const previewColumn = preview.parentElement!;
  const settingsColumn = previewColumn.previousElementSibling!;
  const mobileViewTabs = screen.getByRole('group', { name: 'Customer receipt view' });
  const payment = screen.getByRole('combobox', { name: 'Preview payment' });
  expect(screen.queryByText('Preview payment')).toBeNull();
  expect(payment.className).toContain('w-full');
  const paymentContainer = payment.closest('label')?.parentElement;
  expect(paymentContainer).toBe(previewColumn.firstElementChild);
  expect(paymentContainer?.parentElement).toBe(previewColumn);
  expect(paymentContainer?.className).toBe('mb-3');
  expect(previewColumn.querySelector('[class*="max-w-48"]')).toBeNull();
  expect(card.querySelector('header')?.contains(mobileViewTabs)).toBe(true);
  expect(card.querySelector('p')?.className).toContain('hidden');
  expect(previewColumn.contains(payment)).toBe(true);
  expect(previewColumn.className).toContain('hidden');
  expect(card.className).toContain('max-w-3xl');
  expect(card.className).not.toContain('max-w-full');
  expect(previewColumn.parentElement!.className).toContain('@min-[40rem]/invoice:grid-cols-');
  const editTab = within(mobileViewTabs).getByRole('radio', { name: 'Edit' });
  const previewTab = within(mobileViewTabs).getByRole('radio', { name: 'Preview' });
  expect((editTab as HTMLInputElement).checked).toBe(true);
  expect(settingsColumn.className).toContain('block');
  expect(previewColumn.className).toContain('hidden');
  fireEvent.click(previewTab);
  expect((previewTab as HTMLInputElement).checked).toBe(true);
  expect(settingsColumn.className).toContain('hidden');
  expect(previewColumn.className).toContain('block');
  expect(previewColumn.contains(payment)).toBe(true);
  fireEvent.click(editTab);
  expect(settingsColumn.contains(screen.getByRole('textbox', { name: 'NTN' }))).toBe(true);
  expect(preview.querySelector('header')).toBeNull();
  expect(preview.className).not.toContain('shadow-card');
  expect(screen.queryByRole('heading', { name: 'Invoice preview' })).toBeNull();
  expect(previewColumn.contains(payment)).toBe(true);
  expect(screen.getByRole('radio', { name: '58 mm' }).closest('[aria-label="Invoice preview"]')).toBeNull();

  expect(screen.getByRole('textbox', { name: 'NTN' })).toBeTruthy();
  expect(screen.getByLabelText('Closing line')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Restaurant name' })).toBeNull();
  expect(screen.queryByTitle('Kitchen slip preview')).toBeNull();
  const qr = screen.getByRole('switch', { name: 'Invoice verification QR' });
  expect(Array.from(settingsColumn.querySelectorAll('input, select, textarea')).at(-1)).toBe(qr);
  expect(qr.closest('[aria-label="Invoice preview"]')).toBeNull();

  fireEvent.change(screen.getByRole('textbox', { name: 'NTN' }), { target: { value: '1234567' } });
  fireEvent.change(screen.getByLabelText('Closing line'), { target: { value: 'Visit again' } });
  fireEvent.click(qr);
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  fireEvent.change(payment, { target: { value: 'bank' } });
  expect(localStorage.getItem('restora-browser-paper-width')).toBe('58');
  expect(localStorage.getItem('restora-receipt-layout')).toBe('professional');

  const html = screen.getByTitle('Invoice preview').getAttribute('srcdoc')!;
  expect(html).toContain('Test Grill');
  expect(html).toContain('Visit again');
  expect(html).toContain('professional narrow');
  expect(html).toContain('Tax (5%)');
  expect(html).toContain('Scan to verify this invoice');

  const save = screen.getByRole('button', { name: 'Save changes' });
  const footer = save.closest('footer')!;
  expect(within(footer).getByRole('button', { name: 'Print sample' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();

  fireEvent.click(within(footer).getByRole('button', { name: 'Print sample' }));
  await waitFor(() => expect(printSampleReceipt).toHaveBeenCalledWith(expect.objectContaining({
    html: expect.stringContaining('Scan to verify this invoice'),
    header: expect.objectContaining({
      ntn: '1234567',
      footer: 'Visit again',
      showVerificationQr: true,
      layout: 'professional',
    }),
  })));

  fireEvent.click(save);
  await screen.findByRole('alert');
  expect(screen.getByDisplayValue('1234567')).toBeTruthy();
  expect(screen.getByDisplayValue('Visit again')).toBeTruthy();

  fireEvent.click(save);
  await waitFor(() => expect(api.patch).toHaveBeenLastCalledWith('/settings', {
    receipt: { ntn: '1234567', footer: 'Visit again', showVerificationQr: true },
  }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));

  unmount();
  render(<InvoiceSettingsForm settings={saved} onSaved={vi.fn()} />);
  expect((screen.getByRole('radio', { name: '58 mm' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('radio', { name: 'Professional' }) as HTMLInputElement).checked).toBe(true);
});

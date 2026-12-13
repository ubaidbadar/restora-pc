// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm, type FieldValues } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAuthStore from '../../store/auth_store';
import sampleMe from '../../test/sample_me';
import { rollHeightMm } from '../../utils/print_order';
import ReceiptPreview, { useInvoicePreviewOptions } from './receipt_preview';
import printOnThisPc from '../../utils/print_on_this_pc';

vi.mock('../../utils/offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));
vi.mock('../../utils/print_on_this_pc', () => ({ default: vi.fn(async () => true) }));

function Unsaved() {
  const { control } = useForm<FieldValues>({ defaultValues: { restaurantName: 'New name', logo: '', receipt: { footer: 'See you soon' }, taxByPaymentMethod: { cash: 16, bank: 5 } } });
  return <ReceiptPreview control={control} options={useInvoicePreviewOptions()} />;
}

describe('receipt preview', () => {
  beforeEach(() => {
    useAuthStore.getState().setMe(sampleMe());
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
  });

  it('remembers the receipt style and intercepts Ctrl+P only while mounted', () => {
    const { unmount } = render(<Unsaved />);
    fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
    const preview = screen.getByTitle('Invoice preview').getAttribute('srcdoc');
    expect(preview).toContain('class="professional"');
    expect(preview).toContain('text-size-adjust: 100%');
    const previewFrame = screen.getByTitle('Invoice preview') as HTMLIFrameElement;
    expect(previewFrame.contentDocument?.documentElement.style.overflow).toBe('hidden');
    expect(rollHeightMm(96)).toBe(27.4);
    expect(rollHeightMm(96.1)).toBe(27.5);
    const shortcut = () => fireEvent.keyDown(window, { key: 'p', ctrlKey: true });
    expect(shortcut()).toBe(false);
    const frame = document.querySelector('iframe[aria-hidden="true"]');
    expect(frame?.getAttribute('srcdoc')).toBe(preview?.replace('<style>html { overflow: hidden; }</style>', ''));
    frame?.remove();
    unmount();
    expect(shortcut()).toBe(true);
    render(<Unsaved />);
    expect(screen.getByRole('radio', { name: 'Professional', checked: true })).toBeTruthy();
  });

  it.each([['58 mm', 32], ['80 mm', 48]] as const)('prints the unsaved desktop sample at %s with the selected style', async (paper, width) => {
    Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
    render(<Unsaved />);
    fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
    fireEvent.click(screen.getByRole('radio', { name: paper }));
    fireEvent.click(screen.getByRole('button', { name: 'Print sample' }));
    await waitFor(() => expect(printOnThisPc).toHaveBeenCalled());
    expect(printOnThisPc).toHaveBeenCalledWith(
      expect.objectContaining({ dailyToken: 'SAMPLE' }),
      'receipt',
      undefined,
      expect.any(Function),
      expect.objectContaining({
        width,
        header: expect.objectContaining({ restaurant: 'New name', layout: 'professional' }),
      }),
    );
  });

  it('shows what is typed with the branch of this restaurant, on either paper', () => {
    render(<Unsaved />);
    const html = () => screen.getByTitle('Invoice preview').getAttribute('srcdoc')!;
    expect(html()).toContain('New name');
    expect(html()).toContain('See you soon');
    expect(html()).toContain('Tax (16%)');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sample payment' }), { target: { value: 'bank' } });
    expect(html()).toContain('Tax (5%)');
    expect(html()).toMatch(/bank/i);
    expect(html()).toContain('Main');
    const preview = screen.getByTitle('Invoice preview');
    expect(preview.style.width).toBe('80mm');
    expect(html()).not.toContain(' narrow"');
    fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
    expect(preview.style.width).toBe('58mm');
    expect(html()).toContain(' narrow"');
    expect(fireEvent.keyDown(window, { key: 'p', metaKey: true })).toBe(false);
    const printFrame = document.querySelector<HTMLIFrameElement>('iframe[aria-hidden="true"]')!;
    expect(printFrame.style.width).toBe('58mm');
    expect(printFrame.srcdoc).toBe(html().replace('<style>html { overflow: hidden; }</style>', ''));
  });
});

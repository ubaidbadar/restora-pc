// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useForm, type FieldValues } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAuthStore from '../../store/auth_store';
import sampleMe from '../../test/sample_me';
import { rollHeightMm } from '../../utils/print_order';
import ReceiptPreview, { usePreviewOptions } from './receipt_preview';

vi.mock('../../utils/offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));

function Unsaved() {
  const { control } = useForm<FieldValues>({ defaultValues: { restaurantName: 'New name', logo: '', receipt: { footer: 'See you soon', showVerificationQr: false }, printPreferences: { paper: '80', layout: 'light' }, taxByPaymentMethod: { cash: 16, bank: 5 } } });
  return <ReceiptPreview control={control} options={usePreviewOptions()} />;
}

describe('receipt preview', () => {
  beforeEach(() => {
    useAuthStore.getState().setMe(sampleMe());
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('previews the draft receipt style and intercepts Ctrl+P only while mounted', () => {
    const { unmount } = render(<Unsaved />);
    fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
    const preview = screen.getByTitle('Receipt preview').getAttribute('srcdoc');
    expect(preview).toContain('class="professional"');
    expect(preview).toContain('text-size-adjust: 100%');
    const previewFrame = screen.getByTitle('Receipt preview') as HTMLIFrameElement;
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
    expect(screen.getByRole('radio', { name: 'Light', checked: true })).toBeTruthy();
    expect(localStorage.getItem('restora-receipt-layout')).toBeNull();
  });

  it('shows what is typed with the branch of this restaurant, on either paper', () => {
    render(<Unsaved />);
    const html = () => screen.getByTitle('Receipt preview').getAttribute('srcdoc')!;
    expect(html()).toContain('New name');
    expect(html()).toContain('See you soon');
    expect(html()).toContain('Tax (16%)');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sample payment' }), { target: { value: 'bank' } });
    expect(html()).toContain('Tax (5%)');
    expect(html()).toMatch(/bank/i);
    expect(html()).toContain('Main');
    const preview = screen.getByTitle('Receipt preview');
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

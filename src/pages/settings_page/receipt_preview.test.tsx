// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { rollHeightMm } from '../../utils/print_order';
import ReceiptPreview, { useInvoicePreviewOptions } from './receipt_preview';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function Preview() {
  const options = useInvoicePreviewOptions();
  return <ReceiptPreview html="<!doctype html><html><body>Invoice sample</body></html>" options={options} />;
}

it('remembers the invoice style and paper width while keeping sample payment selectable', () => {
  const { unmount } = render(<Preview />);
  expect(screen.getByTitle('Invoice preview').style.width).toBe('80mm');
  fireEvent.click(screen.getByRole('radio', { name: 'Professional' }));
  fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Sample payment' }), { target: { value: 'bank' } });

  expect(localStorage.getItem('restora-receipt-layout')).toBe('professional');
  expect(localStorage.getItem('restora-browser-paper-width')).toBe('58');
  expect(screen.getByTitle('Invoice preview').style.width).toBe('58mm');
  expect(rollHeightMm(96)).toBe(27.4);
  expect(rollHeightMm(96.1)).toBe(27.5);

  unmount();
  render(<Preview />);
  expect((screen.getByRole('radio', { name: 'Professional' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('radio', { name: '58 mm' }) as HTMLInputElement).checked).toBe(true);
});

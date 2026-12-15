// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { rollHeightMm } from '../../utils/print_order';
import ReceiptPreview from './receipt_preview';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('renders the invoice preview at the selected paper width', () => {
  render(<ReceiptPreview html="<!doctype html><html><body>Invoice sample</body></html>" paper="58" />);

  expect(screen.getByTitle('Invoice preview').style.width).toBe('58mm');
  expect(rollHeightMm(96)).toBe(25.4);
  expect(rollHeightMm(96.1)).toBe(25.5);
});

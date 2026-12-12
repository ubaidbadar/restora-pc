// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type Order from '../types/order';
import { buildPrintHtml } from './print_order';

const order = {
  _id: 'o1', dailyToken: 4, type: 'dine_in', status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash',
  items: [{ itemId: 'm1', name: 'Karahi <Half>', qty: 2, price: 1400 }],
  subtotal: 2800, discount: 0, taxRate: 16, tax: 448, deliveryFee: 0, serviceChargeType: 'percentage', serviceChargeValue: 10, serviceCharge: 280, total: 3528,
  createdAt: '2026-12-07T10:00:00Z', verificationCode: 'AbCdEf0123456789_-abcd',
} as unknown as Order;
const header = { restaurant: 'تندور ہاؤس', ntn: '123', strn: '456', footer: 'شکریہ!' };
const parse = (value: Order) => new DOMParser().parseFromString(buildPrintHtml(value, 'receipt', 48, header), 'text/html');

describe('receipt content', () => {
  it('shows the service charge rate and keeps each tax number whole', () => {
    const doc = parse(order);
    expect(doc.body.textContent).toContain('Service charge (10%)');
    expect(Array.from(doc.querySelectorAll('.tax-number'), (part) => part.textContent)).toEqual(['NTN: 123', 'STRN: 456']);
  });

  it('isolates the direction of typed text and still escapes it', () => {
    const doc = parse(order);
    expect(doc.querySelector('.name bdi')?.textContent).toBe('تندور ہاؤس');
    expect(doc.querySelector('.footer bdi')?.textContent).toBe('شکریہ!');
    expect(doc.querySelector('tbody bdi')?.textContent).toBe('Karahi <Half>');
  });

  it('renders the centered professional hierarchy and shared invoice content', () => {
    const doc = new DOMParser().parseFromString(
      buildPrintHtml(order, 'receipt', 48, { ...header, layout: 'professional', showVerificationQr: true }),
      'text/html',
    );
    expect(doc.body.classList.contains('professional')).toBe(true);
    expect(Array.from(doc.querySelectorAll('.meta-label'), part => part.textContent)).toEqual(['INVOICE', 'DATE', 'ORDER', 'TIME']);
    expect(doc.querySelector('.head')?.textContent).toContain('تندور ہاؤس');
    expect(doc.querySelector('.verification-copy')?.textContent).toContain('Scan to verify this invoice');
    expect(doc.querySelector('.grand')?.textContent).toContain('TOTAL');
    expect(doc.querySelector('.footer')?.textContent).toContain('Powered by Restora');
  });

  it('boxes a cancelled order so it cannot pass for a bill', () => {
    expect(parse({ ...order, status: 'cancelled' }).querySelector('.status')?.textContent).toBe('CANCELLED');
  });
});

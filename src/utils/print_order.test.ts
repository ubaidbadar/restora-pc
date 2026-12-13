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
  it('separates a partial payment from the remaining balance', () => {
    const doc = parse({ ...order, paymentStatus: 'khata', payments: [{ method: 'cash', amount: 3000 }, { method: 'khata', amount: 528 }] });
    expect(doc.body.textContent).toContain('CashRs 3,000');
    expect(doc.body.textContent).toContain('Khata balanceRs 528');
    expect(doc.querySelector('.paid-stamp-title')).toBeNull();
  });

  it('shows the service charge rate and keeps each tax number whole', () => {
    const doc = parse(order);
    expect(doc.body.textContent).toContain('Service charge (10%)');
    expect(Array.from(doc.querySelectorAll('.tax-number'), (part) => part.textContent)).toEqual(['NTN: 123', 'STRN: 456']);
  });

  it('isolates the direction of typed text and still escapes it', () => {
    const doc = parse(order);
    expect(doc.querySelector('.brand-name bdi')?.textContent).toBe('تندور ہاؤس');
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
    expect(doc.querySelector('.header')?.textContent).toContain('تندور ہاؤس');
    expect(doc.querySelector('.verify-info')?.textContent).toContain('Scan to verify this invoice');
    expect(doc.querySelector('.total-row')?.textContent).toContain('TOTAL');
    expect(doc.querySelector('.footer')?.textContent).toContain('Powered by Restora');
  });

  it('boxes a cancelled order so it cannot pass for a bill', () => {
    expect(parse({ ...order, status: 'cancelled' }).querySelector('.status')?.textContent).toBe('CANCELLED');
  });
});

describe.each(['light', 'professional'] as const)('%s served by', layout => {
  it.each([32, 48] as const)('keeps the staff name in order details and out of the footer at width %i', width => {
    const staff = '  A & B <Shift>  ';
    const render = (takenBy?: string) => new DOMParser().parseFromString(
      buildPrintHtml({ ...order, takenBy }, 'receipt', width, { layout }), 'text/html',
    );
    const doc = render(staff);
    expect(doc.querySelector('.meta-section')?.textContent).toContain('Served by' + staff.trim());
    expect(doc.querySelector('.footer')?.textContent).not.toContain('Served by');
    expect(doc.querySelector('.print-meta')?.textContent).toMatch(layout === 'light'
      ? /^\d{1,2}:\d{2} [AP]M · Restora$/
      : /^Printed \d{1,2}:\d{2} [AP]MPowered by Restora$/);
    for (const blank of [undefined, '   ']) expect(render(blank).body.textContent).not.toContain('Served by');
    expect(buildPrintHtml({ ...order, takenBy: staff }, 'kitchen')).not.toContain('Served by');
  });
});

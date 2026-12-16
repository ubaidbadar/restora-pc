// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type Order from '../types/order';
import { buildKitchenPrintHtml } from './kitchen_print';

const base: Order = {
  _id: 'k1',
  dailyToken: 1,
  branchId: 'b1',
  type: 'dine_in',
  tableName: 'T1',
  status: 'new',
  customer: { name: 'Ahmed Raza' },
  items: [
    { itemId: 'karahi', name: 'Chicken Karahi', sizeName: 'Half', qty: 1, price: 1400 },
    { itemId: 'naan', name: 'Roghni Naan', qty: 2, price: 80 },
  ],
  subtotal: 1560,
  discount: 0,
  taxRate: 0,
  tax: 0,
  deliveryFee: 0,
  total: 1560,
  paymentStatus: 'unpaid',
  createdAt: '2026-12-13T09:00:00.000Z',
  updatedAt: '2026-12-13T09:00:00.000Z',
};

const updated: Order = {
  ...base,
  dailyToken: '1 CHANGED',
  updatedAt: '2026-12-13T09:04:00.000Z',
  items: [
    { itemId: 'mint', name: 'NEW Mint Margarita', qty: 1, price: 0 },
    { itemId: 'naan', name: 'CANCEL Roghni Naan', sizeId: 'naan-half', qty: 2, price: 0 },
    { itemId: 'naan', name: 'NEW Roghni Naan', sizeId: 'naan-half', qty: 3, price: 0 },
    { itemId: 'drink', name: 'CANCEL Soft Drink (Regular)', qty: 2, price: 0 },
    { itemId: 'karahi', name: 'ALREADY SENT Chicken Karahi', sizeName: 'Half', qty: 1, price: 0 },
  ],
};

const cancelled: Order = {
  ...base,
  dailyToken: '1 CANCELLED',
  status: 'cancelled',
  cancellation: { at: '2026-12-13T09:05:00.000Z', byName: 'Ahmed Raza', note: 'Customer requested cancellation' },
  items: base.items.map(item => ({ ...item, name: 'CANCEL ' + item.name })),
};

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('centralized kitchen slip renderer', () => {
  it.each(['standard', 'lite'] as const)('renders a new ticket in the %s design at both paper widths', layout => {
    for (const width of [32, 48] as const) {
      const html = buildKitchenPrintHtml(base, width, layout);
      const doc = parse(html);
      expect(doc.body.classList.contains(layout)).toBe(true);
      expect(doc.body.textContent).toContain('#1');
      expect(doc.body.textContent).toContain('New Order');
      expect(doc.body.textContent).toContain('Table T1');
      expect(doc.body.textContent).toContain('Chicken Karahi (Half)');
      if (layout === 'standard') expect(doc.body.textContent).toContain('Ahmed Raza');
      else {
        expect(doc.querySelector('.header-meta')?.textContent).toContain('Table T1');
        expect(doc.body.textContent).not.toContain('Ahmed Raza');
      }
      expect(doc.body.textContent).toContain('Roghni Naan');
      expect(html).toContain('@page{margin:0}');
      expect(html).not.toContain('mm auto');
      expect(html).not.toContain('fonts.googleapis.com');
      expect(doc.body.textContent).not.toContain('1400');
      expect(doc.body.textContent).not.toContain('Rs');
    }
  });

  it('groups quantity changes and distinguishes additions, cancellations and already-sent items', () => {
    const doc = parse(buildKitchenPrintHtml(updated, 48, 'standard'));
    expect(doc.body.textContent).toContain('Updated');
    expect(doc.querySelector('.diff-tag--add')?.textContent).toBe('Add');
    for (const layout of ['standard', 'lite'] as const) {
      for (const width of [32, 48] as const) {
        const badge = parse(buildKitchenPrintHtml(updated, width, layout)).querySelector('.diff-tag--mod');
        expect(badge?.children).toHaveLength(3);
        expect(badge?.children[0]?.textContent).toBe('2');
        expect(badge?.children[1]?.tagName.toLowerCase()).toBe('svg');
        expect(badge?.children[1]?.getAttribute('aria-hidden')).toBe('true');
        expect(badge?.children[2]?.textContent).toBe('3');
        expect(badge?.getAttribute('aria-label')).toBe('Quantity changed from 2 to 3');
      }
    }
    expect(doc.querySelector('.diff-tag--void')?.textContent).toBe('Cancel');
    expect(doc.body.textContent).toContain('Already sent');
    expect(doc.querySelectorAll('.items-table tbody tr')).toHaveLength(4);
    expect(doc.querySelector('.footer')?.textContent).toContain('5 Active Items');
    expect(doc.body.textContent).not.toContain('NEW Mint');
    expect(doc.body.textContent).not.toContain('CANCEL Roghni');
  });

  it('prints a clear do-not-cook cancellation ticket with the cancellation time', () => {
    const doc = parse(buildKitchenPrintHtml(cancelled, 48, 'standard'));
    expect(doc.body.textContent).toContain('Cancelled · Do Not Cook');
    expect(doc.body.textContent).toContain('Cancelled');
    expect(doc.body.textContent).toContain('Ahmed Raza');
    expect(doc.body.textContent).toContain('13 Dec 2026');
    expect(doc.body.textContent).not.toContain('Cancelled by');
    expect(doc.body.textContent).not.toContain('Customer requested cancellation');
    expect(doc.querySelector('.ticket-number')?.classList.contains('mono')).toBe(true);
    expect(doc.querySelector('.is-void')).not.toBeNull();
    expect(doc.querySelector('.footer')?.textContent).toContain('Order Cancelled');
    expect(doc.body.classList.contains('standard')).toBe(true);
  });

  it('labels a manual kitchen reprint so it cannot be mistaken for a new order', () => {
    const reprint = { ...base, dailyToken: '1 REPRINT' };
    expect(parse(buildKitchenPrintHtml(reprint)).body.textContent).toContain('Reprint');
  });
});

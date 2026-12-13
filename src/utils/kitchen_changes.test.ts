import { describe, expect, it } from 'vitest';
import type OrderItem from '../types/order_item';
import kitchenChanges from './kitchen_changes';

const item = (itemId: string, name: string, qty: number, sizeId?: string): OrderItem => ({
  itemId,
  name,
  qty,
  price: 0,
  ...(sizeId ? { sizeId } : {}),
});

describe('shared kitchen changes', () => {
  it('includes unchanged dishes as context while preserving cancel-before-add order', () => {
    const before = [
      item('karahi', 'Chicken Karahi', 1, 'half'),
      item('naan', 'Roghni Naan', 2),
      item('drink', 'Soft Drink', 2),
    ];
    const after = [
      item('karahi', 'Chicken Karahi', 1, 'half'),
      item('naan', 'Roghni Naan', 3),
      item('mint', 'Mint Margarita', 1),
    ];

    expect(kitchenChanges(before, after).map(line => [line.name, line.qty])).toEqual([
      ['CANCEL Roghni Naan', 2],
      ['CANCEL Soft Drink', 2],
      ['NEW Roghni Naan', 3],
      ['NEW Mint Margarita', 1],
      ['ALREADY SENT Chicken Karahi', 1],
    ]);
  });

  it('marks every unchanged dish for context when nothing changed', () => {
    const order = [item('karahi', 'Chicken Karahi', 1), item('naan', 'Roghni Naan', 2)];
    expect(kitchenChanges(order, order).map(line => line.name)).toEqual([
      'ALREADY SENT Chicken Karahi',
      'ALREADY SENT Roghni Naan',
    ]);
  });

  it('marks every removed dish as cancelled', () => {
    const order = [item('karahi', 'Chicken Karahi', 1), item('naan', 'Roghni Naan', 2)];
    expect(kitchenChanges(order, []).map(line => line.name)).toEqual([
      'CANCEL Chicken Karahi',
      'CANCEL Roghni Naan',
    ]);
  });

  it('treats a line with a different note as a removal and an addition', () => {
    const tea = { ...item('tea', 'Tea', 2), note: 'no sugar' };
    const before = [tea];
    const after = [{ ...tea, note: undefined }, { ...tea, qty: 1, note: 'extra hot' }];
    expect(kitchenChanges(before, after).map(line => line.name)).toEqual([
      'CANCEL Tea',
      'NEW Tea',
    ]);
  });
});

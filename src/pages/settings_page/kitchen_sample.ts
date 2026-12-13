import type Order from '../../types/order';

export type TicketSample = 'new' | 'updated' | 'cancelled';

export default function kitchenSample(ticket: TicketSample, createdAt: string): Order {
  const base: Order = {
    _id: 'kitchen-sample',
    dailyToken: 'SAMPLE',
    branchId: '',
    type: 'dine_in',
    tableName: 'T1',
    status: 'new',
    customer: { name: 'Ahmed Raza' },
    items: [
      { itemId: 'karahi', name: 'Chicken Karahi', sizeName: 'Half', qty: 1, price: 0 },
      { itemId: 'naan', name: 'Roghni Naan', qty: 2, price: 0 },
      { itemId: 'drink', name: 'Soft Drink (Regular)', qty: 2, price: 0 },
    ],
    subtotal: 0,
    discount: 0,
    taxRate: 0,
    tax: 0,
    deliveryFee: 0,
    total: 0,
    paymentStatus: 'unpaid',
    createdAt,
    updatedAt: createdAt,
  };

  if (ticket === 'updated') {
    return {
      ...base,
      dailyToken: 'SAMPLE CHANGED',
      updatedAt: new Date(new Date(createdAt).getTime() + 4 * 60_000).toISOString(),
      items: [
        { itemId: 'mint', name: 'NEW Mint Margarita', qty: 1, price: 0 },
        { itemId: 'naan', name: 'CANCEL Roghni Naan', sizeId: 'naan-half', qty: 2, price: 0 },
        { itemId: 'naan', name: 'NEW Roghni Naan', sizeId: 'naan-half', qty: 3, price: 0 },
        { itemId: 'drink', name: 'CANCEL Soft Drink (Regular)', qty: 2, price: 0 },
        { itemId: 'karahi', name: 'ALREADY SENT Chicken Karahi', sizeName: 'Half', qty: 1, price: 0 },
      ],
    };
  }

  if (ticket === 'cancelled') {
    return {
      ...base,
      dailyToken: 'SAMPLE CANCELLED',
      status: 'cancelled',
      cancellation: { at: new Date(new Date(createdAt).getTime() + 5 * 60_000).toISOString(), byName: 'Ahmed Raza', note: 'Customer requested cancellation' },
      items: base.items.map(item => ({ ...item, name: 'CANCEL ' + item.name })),
    };
  }

  return base;
}

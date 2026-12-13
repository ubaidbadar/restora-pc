// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../../config/api';
import { resetBreakpoints } from '../../hooks/useBreakpoint';
import getCache from '../../store/get_cache';
import useAuthStore from '../../store/auth_store';
import useOutboxStore from '../../store/outbox_store';
import sampleMe from '../../test/sample_me';
import type CartItem from '../../types/cart_item';
import type Customer from '../../types/customer';
import type Menu from '../../types/menu';
import type Order from '../../types/order';
import NewOrderPage from '.';

vi.mock('../../config/api', () => {
  const fn = vi.fn() as unknown as Record<string, unknown>;
  fn.get = vi.fn();
  fn.post = vi.fn();
  fn.put = vi.fn();
  fn.request = vi.fn();
  return { default: fn };
});
vi.mock('../../utils/offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));

const mocked = api as unknown as ReturnType<typeof vi.fn> & { post: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn>; request: ReturnType<typeof vi.fn> };

const MENU: Menu = {
  categories: [
    { _id: 'c1', name: 'Karahi', sortOrder: 0 },
    { _id: 'c2', name: 'Rice & Biryani', sortOrder: 1 },
  ],
  addonGroups: [{ _id: 'g1', name: 'Raita', min: 0, max: 1, options: [{ _id: 'o1', name: 'Raita', price: 50 }] }],
  items: [
    { _id: 'd1', categoryId: 'c1', name: 'Chicken Karahi', sizes: [{ _id: 's1', name: '', price: 1000 }], addonGroupIds: [], includes: [], days: [], from: '', to: '', soldOut: false, hidden: false },
    { _id: 'd2', categoryId: 'c2', name: 'Biryani', sizes: [{ _id: 's2', name: 'Half', price: 300 }, { _id: 's3', name: 'Full', price: 550 }], addonGroupIds: ['g1'], includes: [], days: [], from: '', to: '', soldOut: false, hidden: false },
  ],
};
const CUSTOMERS: Customer[] = [
  { _id: 'cu1', name: 'Ali Raza', phone: '+923001234567', tags: [], khataBalance: 500, orderCount: 3, totalSpent: 3000, createdAt: '2026-01-01' },
  { _id: 'cu2', name: 'Sara Khan', phone: '+923009876543', tags: [], khataBalance: 0, orderCount: 2, totalSpent: 1800, createdAt: '2026-01-02' },
];

/** Answers the GETs the page makes (menu, customers, tables). */
const answers: Record<string, unknown> = {
  '/menu': MENU,
  '/customers': CUSTOMERS,
  '/customers/cu1': { ...CUSTOMERS[0], addresses: ['House 17, Street 4', 'Old address'], area: 'Gulberg' },
  '/customers/cu2': { ...CUSTOMERS[1], addresses: ['Shop 8, Main Road'], area: 'Model Town' },
  '/tables': [],
};

let wide = true;
function setWidth(isWide: boolean) {
  wide = isWide;
  window.matchMedia = ((query: string) => ({
    // Wide is a desktop: the order panel docks beside the menu from xl (80rem) up (ui/docked_sheet).
    matches: query.includes('min-width: 48rem') || query.includes('min-width: 64rem') || query.includes('min-width: 80rem') ? wide : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  resetBreakpoints();
}

function setTabletWidth() {
  window.matchMedia = ((query: string) => ({
    // A 768px tablet: above md, but below the lg drawer breakpoint.
    matches: query === '(min-width: 40rem)' || query === '(min-width: 48rem)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  resetBreakpoints();
}

function renderPage(element = <NewOrderPage />) {
  return render(
    <MemoryRouter initialEntries={['/orders/new']}>
      <Routes>
        <Route path="/orders/new" element={element} />
        <Route path="/orders" element={<p>Orders board</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const dishTile = (name: string) => screen.getByText(name, { selector: 'span' }).closest('button')!;
const placeOrder = () => fireEvent.click(screen.getByRole('button', { name: /place order|save changes/i }));
const customerSearch = () => {
  const add = screen.queryByRole('button', { name: 'Add customer' });
  if (add) fireEvent.click(add);
  return screen.getByRole('combobox', { name: /find customer/i });
};
const pick = (label: RegExp) => fireEvent.click(screen.getByRole('radio', { name: label }));

beforeEach(() => {
  setWidth(true);
  mocked.mockReset();
  mocked.mockImplementation(async (config: { url: string }) => ({ data: answers[config.url] }));
  mocked.post.mockReset();
  mocked.put.mockReset();
  answers['/tables'] = [];
  useAuthStore.getState().setMe(sampleMe());
  useOutboxStore.setState({ items: [], savedIds: {}, online: true });
  getCache.clear?.();
  window.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('New order (desktop)', () => {
  it('starts new orders as dine-in with service charge controls already visible', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');

    expect((screen.getByRole('radio', { name: /Dine-in/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByLabelText(/Table/)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Service charge' })).toBeTruthy();
    const chargeType = screen.getByRole('combobox', { name: 'Charge type' }) as HTMLSelectElement;
    expect(chargeType.value).toBe('percentage');
    expect(chargeType.style.width).toBe('auto');
    expect(chargeType.className).toContain('shrink-0');
    const charge = screen.getByRole('region', { name: 'Service charge' });
    expect(within(charge).getByRole('heading', { name: 'Service charge' })).toBeTruthy();
    expect(chargeType.closest('label')?.textContent).toContain('Type');
    expect((screen.getByRole('spinbutton', { name: 'Percentage (%)' }) as HTMLInputElement).value).toBe('0');
    expect(screen.queryByRole('button', { name: 'Add service charge' })).toBeNull();
  });

  it('keeps ordered dishes in their own column and checkout flush on the right', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));

    const order = screen.getByRole('region', { name: 'Order' });
    const checkout = screen.getByRole('complementary', { name: 'Checkout' });
    const lines = within(order).getByRole('list', { name: 'Items in this order' });
    expect(lines.parentElement?.className).toContain('overflow-y-auto');
    expect(lines.parentElement?.parentElement).toBe(order);
    expect(checkout.parentElement).toBe(order.parentElement);
    expect(checkout.parentElement?.className).toContain('fixed inset-y-0 inset-e-0');
    expect(order.className).toContain('border-e');
    expect(order.className).toContain('overflow-hidden');
    const orderHeading = within(order).getByRole('heading', { name: 'Order' });
    expect(orderHeading.parentElement).toBe(order);
    expect(orderHeading.className).toContain('border-b');
    expect(within(checkout).getByRole('heading', { name: 'Checkout' })).toBeTruthy();
    expect(within(checkout).queryByRole('list', { name: 'Items in this order' })).toBeNull();
    expect(within(checkout).getByRole('button', { name: 'Place order' })).toBeTruthy();
  });

  it('centres the empty order hint and places Add customer beside Add discount', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');

    const order = screen.getByRole('region', { name: 'Order' });
    const hint = within(order).getByText('Tap a dish to add it.');
    expect(hint.parentElement?.className).toContain('flex-1');
    expect(hint.parentElement?.className).toContain('items-center');

    const checkout = screen.getByRole('complementary', { name: 'Checkout' });
    const heading = within(checkout).getByRole('heading', { name: 'Checkout' });
    const addDiscount = within(checkout).getByRole('button', { name: 'Add discount' });
    const addCustomer = within(checkout).getByRole('button', { name: 'Add customer' });
    const actionRow = addCustomer.parentElement?.parentElement;
    expect(addCustomer.className).toContain('text-primary');
    expect(addCustomer.className).not.toContain('border-border-strong');
    expect(actionRow).toBe(addDiscount.parentElement);
    expect(actionRow?.className).toContain('justify-between');
    expect(actionRow?.className).toContain('gap-3');
    expect(heading.parentElement).not.toBe(actionRow);
    expect(heading.parentElement?.className).toContain('sticky top-0');

    fireEvent.click(addCustomer);
    expect(screen.getByRole('dialog')).toBeTruthy();
    const customerDialog = screen.getByRole('dialog');
    expect(within(customerDialog).getByRole('heading', { name: 'Select customer' })).toBeTruthy();
    expect(customerDialog.className).toContain('sm:max-w-xl');
    expect(within(customerDialog).getByRole('combobox', { name: /Find customer/i })).toBeTruthy();
    const customerList = await within(customerDialog).findByRole('listbox');
    expect(customerList.parentElement?.className).not.toContain('absolute');
    expect(customerList.parentElement?.className).not.toContain('fixed');
    expect(await within(customerDialog).findByRole('option', { name: /Ali Raza/ })).toBeTruthy();
  });

  it('wraps desktop categories without arrow controls and shows the selected quantity on each category', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');

    const categories = screen.getByRole('group', { name: 'Category' });
    const chips = Array.from(categories.querySelectorAll('div')).find((element) => element.className.includes('lg:flex-wrap'));
    expect(chips?.className).toContain('lg:flex-wrap');
    expect(chips?.className).toContain('[@media(hover:hover)_and_(pointer:fine)]:flex-wrap');
    expect(within(categories).queryByRole('button', { name: /Scroll category/ })).toBeNull();

    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.click(dishTile('Chicken Karahi'));
    expect(within(categories).getByRole('radio', { name: 'All 2' })).toBeTruthy();
    expect(within(categories).getByRole('radio', { name: 'Karahi 2' })).toBeTruthy();
  });

  it('adds dishes, counts them and totals the order', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.click(dishTile('Chicken Karahi'));
    const cart = screen.getByRole('list', { name: 'Items in this order' });
    expect(within(cart).getByLabelText('2 Chicken Karahi')).toBeTruthy();
    expect(screen.getByText('2 items')).toBeTruthy();
    expect(screen.getAllByText('Rs 2,000').length).toBeGreaterThan(0);
    fireEvent.click(within(cart).getByRole('button', { name: 'One less Chicken Karahi' }));
    fireEvent.click(within(cart).getByRole('button', { name: 'One less Chicken Karahi' }));
    expect(screen.queryByRole('list', { name: 'Items in this order' })).toBeNull();
  });

  it('keeps unit prices read-only for staff without discount permission', async () => {
    const me = sampleMe();
    me.workplace!.permissions = me.workplace!.permissions.filter((permission) => permission !== 'orders:discount');
    useAuthStore.getState().setMe(me);
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));

    const cart = screen.getByRole('list', { name: 'Items in this order' });
    expect(within(cart).queryByRole('spinbutton', { name: 'Unit price for Chicken Karahi' })).toBeNull();
    expect(within(cart).getAllByText('Rs 1,000')).toHaveLength(2);
    expect(within(cart).queryByText(/Menu price/)).toBeNull();
  });

  it('shows category labels on the menu picker, not on order lines or the API', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv-category', dailyToken: 81 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    expect(within(dishTile('Chicken Karahi')).getByText('Karahi', { exact: true })).toBeTruthy();
    expect(within(dishTile('Biryani')).getByText('Rice & Biryani', { exact: true })).toBeTruthy();
    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.click(dishTile('Biryani'));

    const picker = screen.getByRole('dialog', { name: 'Biryani' });
    fireEvent.click(within(picker).getByRole('radio', { name: /Full · Rs 550/ }));
    fireEvent.click(within(picker).getByRole('button', { name: /Raita/ }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Add · Rs 600' }));

    const cart = screen.getByRole('list', { name: 'Items in this order' });
    const lines = within(cart).getAllByRole('listitem');
    expect(lines).toHaveLength(2);
    expect(within(cart).queryByText('Karahi', { exact: true })).toBeNull();
    expect(within(cart).queryByText('Rice & Biryani', { exact: true })).toBeNull();

    pick(/^Takeaway$/);
    placeOrder();
    await screen.findByText('Orders board');
    const body = mocked.post.mock.calls[0]![1];
    expect(body.items.every((item: Record<string, unknown>) => !('categoryName' in item))).toBe(true);
  });

  it('allows a per-order unit price override without changing the menu price', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv-price', dailyToken: 80 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));

    const price = screen.getByRole('spinbutton', { name: 'Unit price for Chicken Karahi' }) as HTMLInputElement;
    expect(price.value).toBe('1000');
    fireEvent.change(price, { target: { value: '850' } });

    expect(screen.getByText('Menu price Rs 1,000')).toBeTruthy();
    expect(screen.getAllByText('Rs 850').length).toBeGreaterThan(0);
    expect(MENU.items[0]!.sizes[0]!.price).toBe(1000);
    pick(/^Takeaway$/);

    placeOrder();
    await screen.findByText('Orders board');
    const body = mocked.post.mock.calls[0]![1];
    expect(body.items[0]).toMatchObject({ itemId: 'd1', sizeId: 's1', addonIds: [], qty: 1, price: 850 });
    expect(body.items[0].menuPrice).toBeUndefined();
  });

  it('submits a deliberate reset to the saved menu price when editing an order', async () => {
    mocked.put.mockResolvedValue({ data: { _id: 'o-reset', dailyToken: 10 } });
    const order = {
      _id: 'o-reset', dailyToken: 10, type: 'takeaway',
      items: [{ itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', sizeName: '', addonIds: [], price: 850, menuPrice: 1000, priceOverridden: true, qty: 1 }],
      discount: 0, deliveryFee: 0, status: 'preparing', paymentStatus: 'unpaid', createdAt: '',
    } as unknown as Order;
    const items: CartItem[] = [{
      key: 'd1|s1||price:850', itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', sizeName: '',
      addonIds: [], price: 850, menuPrice: 1000, priceOverridden: true, savedPrice: 850, qty: 1,
    }];
    renderPage(<NewOrderPage editing={{ order, items }} />);
    await screen.findByText('Edit order #10');

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Unit price for Chicken Karahi' }), { target: { value: '1000' } });
    expect(screen.queryByText('Menu price Rs 1,000')).toBeNull();

    placeOrder();
    await screen.findByText('Orders board');
    const body = mocked.put.mock.calls[0]![1];
    expect(body.items[0]).toMatchObject({ itemId: 'd1', price: 1000 });
    expect(body.items[0].menuPrice).toBeUndefined();
    expect(body.items[0].savedPrice).toBeUndefined();
    expect(body.items[0].priceOverridden).toBeUndefined();
  });

  it('keeps a manual price override in the offline order and its sync payload', async () => {
    useOutboxStore.setState({ online: false });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Unit price for Chicken Karahi' }), { target: { value: '850' } });
    pick(/^Takeaway$/);

    placeOrder();
    await screen.findByText('Orders board');
    const [item] = useOutboxStore.getState().items;
    expect((item!.body as { items: { price?: number }[] }).items[0]!.price).toBe(850);
    expect((item!.preview as Order).items[0]).toMatchObject({ price: 850, menuPrice: 1000 });
    expect((item!.preview as Order).total).toBe(850);
  });

  it('keeps a saved manual price override when editing an order', async () => {
    mocked.put.mockResolvedValue({ data: { _id: 'o-price', dailyToken: 9 } });
    const order = {
      _id: 'o-price', dailyToken: 9, type: 'takeaway',
      items: [{ itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', sizeName: '', addonIds: [], price: 850, menuPrice: 1000, priceOverridden: true, qty: 1 }],
      discount: 0, deliveryFee: 0, status: 'preparing', paymentStatus: 'unpaid', createdAt: '',
    } as unknown as Order;
    const items: CartItem[] = [{
      key: 'd1|s1||price:850', itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', sizeName: '',
      addonIds: [], price: 850, menuPrice: 1000, priceOverridden: true, savedPrice: 850, qty: 1,
    }];
    renderPage(<NewOrderPage editing={{ order, items }} />);
    await screen.findByText('Edit order #9');
    expect((screen.getByRole('spinbutton', { name: 'Unit price for Chicken Karahi' }) as HTMLInputElement).value).toBe('850');

    placeOrder();
    await screen.findByText('Orders board');
    const body = mocked.put.mock.calls[0]![1];
    expect(body.items[0]).toMatchObject({ itemId: 'd1', price: 850 });
  });

  it('opens size and add-on choices by tapping a dish that has options', async () => {
    renderPage();
    await screen.findByText('Biryani');
    fireEvent.click(dishTile('Biryani'));
    const picker = screen.getByRole('dialog');
    expect(within(picker).getByRole('heading', { name: 'Biryani' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Options for Biryani' })).toBeNull();
    fireEvent.click(await within(picker).findByRole('radio', { name: /Full · Rs 550/ }));
    fireEvent.click(within(picker).getByRole('button', { name: /^Raita/ }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Add · Rs 600' }));
    await waitFor(() => expect(screen.getByText('1 item')).toBeTruthy());
    expect(screen.getAllByText('Rs 600').length).toBeGreaterThan(0);
  });

  it('saves an optional takeaway name for a walk-in', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv-name', dailyToken: 70 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.change(screen.getByLabelText('Name (optional)'), { target: { value: 'For Ahmed' } });
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ type: 'takeaway', newName: 'For Ahmed' });
  });

  it('defaults the takeaway name to the selected customer', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv-customer-name', dailyToken: 71 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    expect(screen.queryByLabelText('Name (optional)')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Ali Raza' })).toBeTruthy();
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ customerId: 'cu1', newName: 'Ali Raza' });
  });

  it('switches from payment status tabs to individual payment method chips', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Paid now$/);
    expect(screen.getByRole('group', { name: 'Paid by' })).toBeTruthy();
    pick(/^Card$/);
    expect((screen.getByRole('radio', { name: 'Card' }) as HTMLInputElement).checked).toBe(true);
  });

  it('shows dine-in service charge controls by default and updates the total', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv-charge', dailyToken: 72 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    expect(screen.getByRole('region', { name: 'Service charge' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add service charge' })).toBeNull();
    fireEvent.change(await screen.findByLabelText(/Table/), { target: { value: '6' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Percentage (%)' }), { target: { value: '10' } });
    expect(screen.getAllByText('Rs 1,100').length).toBeGreaterThan(0);
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ type: 'dine_in', serviceChargeType: 'percentage', serviceChargeValue: 10 });
  });

  it('uses fixed service charge and does not charge delivery for it', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Charge type' }), { target: { value: 'fixed' } });
    fireEvent.change(screen.getByLabelText('Amount (Rs)'), { target: { value: '175' } });
    expect(screen.getAllByText('Rs 1,175').length).toBeGreaterThan(0);
    pick(/Delivery/);
    expect(screen.queryByLabelText('Amount (Rs)')).toBeNull();
    expect(screen.getAllByText('Rs 1,000').length).toBeGreaterThan(0);
  });

  it('places a takeaway order and goes to the board', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv1', dailyToken: 7 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    const [url, body] = mocked.post.mock.calls[0]!;
    expect(url).toBe('/orders');
    expect(body).toMatchObject({ type: 'takeaway', paymentStatus: 'unpaid', items: [{ itemId: 'd1', sizeId: 's1', qty: 1 }] });
    expect(body.paymentMethod).toBeUndefined();
    expect(body.clientId).toBeTruthy();
  });

  it('refuses an empty order and Paid without a method, but allows dine-in without a table', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    expect(screen.getByRole('button', { name: 'Place order' }).hasAttribute('disabled')).toBe(true);

    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Dine-in/);
    pick(/^Paid now$/);
    placeOrder();
    expect(await screen.findByText('Pick how the customer paid')).toBeTruthy();
    expect(mocked.post).not.toHaveBeenCalled();

    mocked.post.mockResolvedValue({ data: { _id: 'srv2', dailyToken: 8 } });
    pick(/^Cash$/);
    placeOrder();
    await screen.findByText('Orders board');
    const body = mocked.post.mock.calls[0]![1];
    expect(body).toMatchObject({ type: 'dine_in', paymentStatus: 'paid', paymentMethod: 'cash' });
    expect(body.tableId).toBeUndefined();
    expect(body.tableName).toBeUndefined();
  });

  it('defaults to the first active table and lets staff clear it', async () => {
    answers['/tables'] = [
      { _id: 'archived', name: 'Old table', archived: true, qrCode: 'old' },
      { _id: 'table-1', name: 'Table 1', archived: false, qrCode: 'one', seats: 4 },
      { _id: 'table-2', name: 'Table 2', archived: false, qrCode: 'two', seats: 2 },
    ];
    mocked.post.mockResolvedValue({ data: { _id: 'srv-table', dailyToken: 9 } });
    renderPage();
    await screen.findByText('Chicken Karahi');

    const table = await screen.findByLabelText('Table (optional)') as HTMLSelectElement;
    expect(table.value).toBe('table-1');
    fireEvent.change(table, { target: { value: '' } });
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();

    await screen.findByText('Orders board');
    const body = mocked.post.mock.calls[0]![1];
    expect(body.tableId).toBeUndefined();
    expect(body.tableName).toBeUndefined();
  });

  it('warns at once that khata needs a customer', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Khata/);
    expect(screen.getByText('Khata needs a saved customer: tap Add customer below.')).toBeTruthy();
  });

  it('finds a customer by name, keeps only their name in checkout, and sends them with the order', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv3', dailyToken: 9 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    const selectedCustomer = screen.getByRole('button', { name: 'Remove Ali Raza' });
    expect(selectedCustomer.className).toContain('text-primary');
    expect(selectedCustomer.className).not.toContain('border-border');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('+923001234567')).toBeNull();
    expect(screen.queryByText('Owes Rs 500')).toBeNull();
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ customerId: 'cu1' });
  });

  it('a number nobody has opens the new customer form with it filled in', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.change(customerSearch(), { target: { value: '0321 7654321' } });
    fireEvent.click(await screen.findByRole('option', { name: /Add “0321-7654321” as a new customer/ }));
    expect(((await screen.findByLabelText(/Mobile number/)) as HTMLInputElement).value).toBe('0321-7654321');
  });

  it('without internet the order waits in the outbox with a device number', async () => {
    useOutboxStore.setState({ online: false });
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post).not.toHaveBeenCalled();
    const [item] = useOutboxStore.getState().items;
    expect(item).toMatchObject({ method: 'post', url: '/orders' });
    expect((item!.preview as Order).total).toBe(1000);
  });

  it('a dropped connection while placing saves it in the outbox instead of failing', async () => {
    mocked.post.mockRejectedValue(Object.assign(new Error('Network Error'), { response: undefined }));
    mocked.request.mockRejectedValue(Object.assign(new Error('Network Error'), { response: undefined }));
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    await screen.findByText('Orders board');
    expect(useOutboxStore.getState().items).toHaveLength(1);
  });

  it('a refused order shows the reason and stays on the page', async () => {
    mocked.post.mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 400, data: { message: '"Chicken Karahi" is sold out in this branch' } } }));
    renderPage();
    await screen.findByText('Chicken Karahi');
    pick(/^Takeaway$/);
    fireEvent.click(dishTile('Chicken Karahi'));
    placeOrder();
    expect(await screen.findByText('"Chicken Karahi" is sold out in this branch')).toBeTruthy();
    expect(screen.queryByText('Orders board')).toBeNull();
  });

  it('delivery needs an address, and its fee and a discount change the total', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv5', dailyToken: 11 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Delivery/);
    placeOrder();
    expect(await screen.findByText('Enter the delivery address')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Complete address/i), { target: { value: 'House 5, Block C' } });
    fireEvent.change(screen.getByLabelText(/Delivery fee/), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add discount' }));
    fireEvent.change(screen.getByLabelText(/Discount/), { target: { value: '100' } });
    await waitFor(() => expect(screen.getAllByText('Rs 1,050').length).toBeGreaterThan(0));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ type: 'delivery', address: 'House 5, Block C', deliveryFee: 150, discount: 100 });
  });

  it('prefills one complete delivery address and does not ask for a separate area', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv6', dailyToken: 12 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Delivery/);
    const address = screen.getByLabelText(/Complete address/) as HTMLInputElement;
    await waitFor(() => expect(address.value).toBe('Gulberg, House 17, Street 4'));
    expect(screen.queryByLabelText('Area')).toBeNull();
    fireEvent.change(address, { target: { value: 'Different entrance, House 20' } });
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({
      customerId: 'cu1', type: 'delivery', address: 'Different entrance, House 20',
    });
    expect(mocked.post.mock.calls[0]![1].area).toBeUndefined();
  });

  it('fills the address when the delivery customer is picked afterward', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Delivery/);
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    await waitFor(() => expect((screen.getByLabelText(/Complete address/) as HTMLInputElement).value).toBe('Gulberg, House 17, Street 4'));
  });

  it('keeps a manually entered delivery address when a customer is picked', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Delivery/);
    fireEvent.change(screen.getByLabelText(/Complete address/i), { target: { value: 'Temporary venue, Main Gate' } });
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    await screen.findByText('Ali Raza');
    expect(screen.queryByLabelText('Area')).toBeNull();
    expect((screen.getByLabelText(/Complete address/) as HTMLInputElement).value).toBe('Temporary venue, Main Gate');
  });

  it('replaces an automatically filled address when switching to a different customer', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    pick(/Delivery/);
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    await waitFor(() => expect((screen.getByLabelText(/Complete address/) as HTMLInputElement).value).toBe('Gulberg, House 17, Street 4'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ali Raza' }));
    fireEvent.change(customerSearch(), { target: { value: 'sara' } });
    fireEvent.click(await screen.findByRole('option', { name: /Sara Khan/ }));
    await waitFor(() => expect((screen.getByLabelText(/Complete address/) as HTMLInputElement).value).toBe('Model Town, Shop 8, Main Road'));
    expect(screen.queryByLabelText('Area')).toBeNull();
  });

  it('shows the applied discount when the entered amount exceeds the subtotal', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));
    fireEvent.click(screen.getByRole('button', { name: 'Add discount' }));
    fireEvent.change(screen.getByLabelText('Discount (Rs)'), { target: { value: '1500' } });
    expect(screen.getByRole('status').textContent).toContain('Only Rs 1,000 can be applied');
    expect(screen.getAllByText('− Rs 1,000').length).toBeGreaterThan(0);
  });

  it('keeps the selected customer beside the discount label while the input spans the full width', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(dishTile('Chicken Karahi'));

    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    const selected = screen.getByRole('button', { name: 'Remove Ali Raza' });

    fireEvent.click(screen.getByRole('button', { name: 'Add discount' }));
    const input = screen.getByLabelText('Discount (Rs)') as HTMLInputElement;
    const label = screen.getByText('Discount (Rs)', { selector: 'label' }) as HTMLLabelElement;
    const header = label.parentElement;
    expect(label.htmlFor).toBe(input.id);
    expect(selected.parentElement?.parentElement).toBe(header);
    expect(header?.className).toContain('justify-between');
    expect(input.closest('div.flex.min-w-0.flex-col')?.contains(header)).toBe(true);

    fireEvent.change(input, { target: { value: '500' } });
    expect((screen.getByLabelText('Discount (Rs)') as HTMLInputElement).value).toBe('500');
    expect(screen.getByRole('button', { name: 'Remove Ali Raza' })).toBeTruthy();
  });

  it('an empty discount box folds back to the link', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add discount' }));
    fireEvent.blur(screen.getByLabelText(/Discount/));
    expect(screen.getByRole('button', { name: 'Add discount' })).toBeTruthy();
  });

  it('editing without internet queues the change and shows it at once', async () => {
    useOutboxStore.setState({ online: false });
    const order = { _id: 'o6', dailyToken: 6, type: 'takeaway', items: [], discount: 0, deliveryFee: 0, status: 'preparing', paymentStatus: 'unpaid', createdAt: '' } as unknown as Order;
    const items = [{ key: 'd1|s1|', itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', addonIds: [], price: 1000, qty: 1 }];
    renderPage(<NewOrderPage editing={{ order, items }} />);
    await screen.findByText('Edit order #6');
    fireEvent.click(within(screen.getByRole('list', { name: 'Items in this order' })).getByRole('button', { name: 'One more Chicken Karahi' }));
    placeOrder();
    await screen.findByText('Orders board');
    expect(mocked.put).not.toHaveBeenCalled();
    const [item] = useOutboxStore.getState().items;
    expect(item).toMatchObject({ method: 'put', url: '/orders/o6' });
    expect((item!.preview as Order).total).toBe(2000);
  });

  it('edits an order: starts with its dishes and type, and saves with PUT', async () => {
    mocked.put.mockResolvedValue({ data: { _id: 'o5', dailyToken: 5 } });
    const order = { _id: 'o5', dailyToken: 5, type: 'delivery', address: 'House 1', items: [], discount: 0, deliveryFee: 100, status: 'new', paymentStatus: 'unpaid', createdAt: '' } as unknown as Order;
    const items = [{ key: 'd1|s1|', itemId: 'd1', name: 'Chicken Karahi', sizeId: 's1', addonIds: [], price: 1000, qty: 2 }];
    renderPage(<NewOrderPage editing={{ order, items }} />);
    expect(await screen.findByText('Edit order #5')).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Delivery/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('radio', { name: /Pay later/ })).toBeNull();
    placeOrder();
    await screen.findByText('Orders board');
    const [url, body] = mocked.put.mock.calls[0]!;
    expect(url).toBe('/orders/o5');
    expect(body).toMatchObject({ type: 'delivery', address: 'House 1', items: [{ itemId: 'd1', qty: 2 }] });
    expect(body.paymentStatus).toBeUndefined();
  });
});

describe('New order (tablet)', () => {
  beforeEach(() => setTabletWidth());

  it('opens checkout as a bottom sheet instead of a centered modal at medium widths', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));

    const sheet = screen.getByRole('dialog', { name: 'Order' });
    expect(sheet.className).toContain('max-h-[92dvh]');
    expect(sheet.className).toContain('w-full');
    expect(sheet.className).toContain('rounded-t-panel');
    expect(sheet.className).not.toContain('sm:rounded-panel');
    expect(sheet.parentElement?.className).toContain('justify-end');
    expect(sheet.parentElement?.className).not.toContain('sm:items-center');
  });
});

describe('New order (phone)', () => {
  beforeEach(() => setWidth(false));

  const sheet = () => screen.getByRole('dialog');

  it('lists dishes with their categories and a + that turns into a stepper', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    expect(within(dishTile('Chicken Karahi')).getByText('Karahi', { exact: true })).toBeTruthy();
    expect(within(dishTile('Biryani')).getByText('Rice & Biryani', { exact: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    expect(screen.getByLabelText('1 Chicken Karahi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'One more Chicken Karahi' }));
    expect(screen.getByLabelText('2 Chicken Karahi')).toBeTruthy();
    expect(screen.getByText('Rs 2,000')).toBeTruthy();
  });

  it('opens size and add-on choices by tapping a dish row with options', async () => {
    renderPage();
    await screen.findByText('Biryani');
    fireEvent.click(dishTile('Biryani'));
    const picker = screen.getByRole('dialog');
    expect(within(picker).getByRole('heading', { name: 'Biryani' })).toBeTruthy();
    fireEvent.click(await within(picker).findByRole('radio', { name: /Full · Rs 550/ }));
    fireEvent.click(within(picker).getByRole('button', { name: /^Raita/ }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Add · Rs 600' }));
    expect(screen.getAllByText('Rs 600').length).toBeGreaterThan(0);
  });

  it('stacks delivery details and keeps quantity taps large in the mobile checkout', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    const dialog = sheet();
    const stepper = within(dialog).getByRole('button', { name: 'One more Chicken Karahi' });
    expect(stepper.className).toContain('size-11');

    pick(/Delivery/);
    const rider = within(dialog).getByLabelText('Rider');
    const container = rider.closest('div.grid');
    expect(container?.className).toContain('grid-cols-1');
    expect(container?.className).toContain('sm:grid-cols-2');
    const deliveryFee = within(dialog).getByLabelText('Delivery fee') as HTMLInputElement;
    expect(deliveryFee.inputMode).toBe('numeric');
  });

  it('keeps the order type and payment when the sheet is closed and opened again', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    pick(/Delivery/);
    pick(/^Khata/);
    // Close (the backdrop), then open again.
    fireEvent.click(sheet().parentElement!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 1000 });
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    expect((screen.getByRole('radio', { name: /Delivery/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: /^Khata/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('keeps the selected customer when the order sheet is closed and reopened', async () => {
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    fireEvent.change(customerSearch(), { target: { value: 'ali' } });
    fireEvent.click(await screen.findByRole('option', { name: /Ali Raza/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Select customer' })).toBeNull());

    const orderSheet = screen.getByRole('dialog', { name: 'Order' });
    fireEvent.click(orderSheet.parentElement!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Order' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    expect(screen.getByRole('button', { name: 'Remove Ali Raza' })).toBeTruthy();
  });

  it('places the order from inside the sheet', async () => {
    mocked.post.mockResolvedValue({ data: { _id: 'srv4', dailyToken: 10 } });
    renderPage();
    await screen.findByText('Chicken Karahi');
    fireEvent.click(screen.getByRole('button', { name: 'Add Chicken Karahi' }));
    fireEvent.click(screen.getByRole('button', { name: /View order/ }));
    pick(/^Takeaway$/);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Place order' }));
    await screen.findByText('Orders board');
    expect(mocked.post.mock.calls[0]![1]).toMatchObject({ type: 'takeaway', items: [{ itemId: 'd1', qty: 1 }] });
  });
});

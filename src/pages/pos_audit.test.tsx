// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import ActivityRow from './settings_page/activity/activity_row';
import ReservationRow from './reservations_page/reservation_row';
import CustomerRow from './customers_page/customer_row';
import ProfileStats from './customer_page/profile_stats';
import KhataPage from './khata_page';
import sampleMe from '../test/sample_me';
import useAuthStore from '../store/auth_store';
import authApi from '../config/auth_api';
import { signOutCurrent } from '../utils/sign_out_account';
import type Customer from '../types/customer';

const at = '2026-12-13T14:10:00.000Z';
const customer: Customer = {
  _id: 'c1', name: 'Customer', phone: '+923001234567', tags: [], khataBalance: 50,
  totalSpent: 0, orderCount: 0, visitCount: 1, lastVisitAt: at, lastDeliveryArea: 'Gulberg', createdAt: at,
};
vi.mock('../hooks/useGet', () => ({ default: () => ({ data: [customer] }) }));
vi.mock('../config/auth_api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../utils/offline_db', () => ({ default: { clear: vi.fn(), set: vi.fn() } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('shows local times and readable activity without repeating email addresses', () => {
  const { container } = render(<ActivityRow entry={{ _id: 'a', action: 'order_created', actor: { via: 'web', name: 'Staff', email: 'staff@example.com' }, target: { type: 'order', label: '#5' }, at }} />);
  expect(container.textContent).toContain('created order');
  expect(container.textContent).toContain('7:10 pm');
  expect(container.textContent).not.toContain('staff@example.com');
});

it('shows the assigned table even after seating', () => {
  render(<ReservationRow reservation={{ _id: 'r', customerId: 'c', branchId: 'b', partySize: 3, dateTime: at, tableId: 't', status: 'seated' }}
    tables={[{ _id: 't', name: 'T5', qrCode: 'test', archived: false }]} tablesLoading={false} retryTables={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByText('T5')).toBeTruthy();
});

it('shows open order activity separately from billed totals and uses the last known area', () => {
  const { container } = render(<MemoryRouter><CustomerRow customer={customer} /><ProfileStats customer={customer} /></MemoryRouter>);
  expect(container.textContent).toContain('Gulberg');
  expect(container.textContent).not.toContain('Never');
  expect(container.textContent).toContain('Rs 0');
});

it('provides a payment action and a draft reminder on the Khata list', () => {
  useAuthStore.getState().setMe(sampleMe());
  render(<MemoryRouter><KhataPage /></MemoryRouter>);
  expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
  expect(decodeURIComponent(screen.getByRole('link', { name: 'Remind' }).getAttribute('href')!)).toContain('Rs 50');
});

it('revokes only the active account even when it is second in the session list', async () => {
  const me = sampleMe();
  useAuthStore.getState().setMe(me);
  vi.mocked(authApi.get).mockResolvedValue({ data: [
    { user: { id: 'other' }, session: { token: 'other' } },
    { user: me.user, session: { token: 'current' } },
  ] });
  vi.mocked(authApi.post).mockResolvedValue({ data: { me: null } });
  await signOutCurrent();
  expect(authApi.post).toHaveBeenCalledExactlyOnceWith('/multi-session/revoke', { sessionToken: 'current' });
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAuthStore from '../../store/auth_store';
import sampleMe from '../../test/sample_me';
import type Order from '../../types/order';
import printSlip from '../../utils/print_slip';
import OrderDetailsDrawer from './order_details_drawer';

vi.mock('../../utils/print_slip', () => ({ default: vi.fn() }));
vi.mock('../../components/order_view', () => ({ default: () => null }));
vi.mock('../../utils/offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));

const order = { _id: 'o1', dailyToken: 7, branchId: 'b1', items: [] } as unknown as Order;

describe('order details', () => {
  beforeEach(() => useAuthStore.getState().setMe(sampleMe()));
  afterEach(cleanup);

  it('prints either slip, one at a time', async () => {
    let done = () => {};
    vi.mocked(printSlip).mockReturnValue(new Promise<void>((resolve) => { done = resolve; }));
    render(<OrderDetailsDrawer order={order} trigger={(open) => <button onClick={open}>Details</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    const receipt = screen.getByRole<HTMLButtonElement>('button', { name: 'Print receipt' });
    fireEvent.click(receipt);
    expect(printSlip).toHaveBeenCalledWith(order, 'receipt');
    expect(receipt.disabled).toBe(true);
    await act(async () => done());
    expect(receipt.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Kitchen slip' }));
    expect(printSlip).toHaveBeenLastCalledWith(order, 'kitchen');
  });
});

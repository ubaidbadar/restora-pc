// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useAuthStore from '../store/auth_store';
import WindowsGoogle from './windows_google';

const post = vi.hoisted(() => vi.fn());
vi.mock('../config/auth_api', () => ({ default: { post } }));

function Location() {
  return <output>{useLocation().pathname}</output>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  useAuthStore.getState().setMe(null);
  vi.stubGlobal('open', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('opens the system browser, waits for explicit approval, then navigates with the authenticated session', async () => {
  const me = { user: { email: 'customer@example.com' }, mode: 'web' };
  post.mockResolvedValueOnce({ data: { device_code: 'device-secret', user_code: 'ABCD-EFGH', expires_in: 300, interval: 5 } })
    .mockResolvedValueOnce({ data: { error: 'authorization_pending' } })
    .mockResolvedValueOnce({ data: { signedIn: true, me } });

  render(<MemoryRouter initialEntries={['/login']}><WindowsGoogle next="/orders" googleEnabled={true} /><Location /></MemoryRouter>);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
  expect(window.open).toHaveBeenCalledExactlyOnceWith('https://app.restora.live/desktop-login', '_blank', 'noopener,noreferrer');
  expect(screen.getByText('ABCD-EFGH')).toBeTruthy();
  expect(screen.queryByText('device-secret')).toBeNull();

  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(useAuthStore.getState().me).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(useAuthStore.getState().me).toEqual(me);
  expect(screen.getByText('/orders')).toBeTruthy();
});

// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GoogleSignIn from './google_sign_in';
import useAuthStore from '../store/auth_store';

const mocks = vi.hoisted(() => ({
  providers: { web: ['google'], googleClientId: 'web-client.apps.googleusercontent.com' } as { web: string[]; googleClientId?: string },
  post: vi.fn(),
  prompt: vi.fn(),
  cancel: vi.fn(),
  initialize: vi.fn<(options: { callback: (response: { credential: string }) => void; nonce: string; client_id: string; auto_select: boolean; use_fedcm_for_prompt: boolean }) => void>(),
  error: vi.fn(),
}));
vi.mock('../hooks/useGet', () => ({ default: () => ({ data: mocks.providers }) }));
vi.mock('../config/auth_api', () => ({ default: { post: mocks.post } }));
vi.mock('../utils/toast', () => ({ default: { error: mocks.error } }));

function Location() {
  return <output>{useLocation().pathname}</output>;
}

function renderSignIn(path = '/login') {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <GoogleSignIn next="/orders" />
        <form onSubmit={event => event.preventDefault()}><button type="submit">Email sign in</button></form>
        <Location />
      </MemoryRouter>
    </StrictMode>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.providers = { web: ['google'], googleClientId: 'web-client.apps.googleusercontent.com' };
  useAuthStore.getState().setMe(null);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('google', { accounts: { id: { initialize: mocks.initialize, prompt: mocks.prompt, cancel: mocks.cancel } } });
});

afterEach(() => {
  cleanup();
  document.querySelector('script[src="https://accounts.google.com/gsi/client"]')?.remove();
  vi.unstubAllGlobals();
});

describe('Google One Tap', () => {
  it('offers the browser account suggestion without automatic sign-in', () => {
    renderSignIn();
    expect(mocks.initialize).toHaveBeenLastCalledWith(expect.objectContaining({
      client_id: mocks.providers.googleClientId,
      auto_select: false,
      use_fedcm_for_prompt: true,
      nonce: expect.any(String),
    }));
    expect(mocks.prompt).toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  });

  it('exchanges a credential once, saves me and navigates without a page reload', async () => {
    const me = { user: { email: 'customer@example.com' }, mode: 'web' };
    mocks.post.mockResolvedValue({ data: { me } });
    renderSignIn();
    const { callback, nonce } = mocks.initialize.mock.lastCall![0];
    await act(async () => {
      callback({ credential: 'google-id-token' });
      callback({ credential: 'google-id-token' });
    });
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/sign-in/social', {
      provider: 'google', idToken: { token: 'google-id-token', nonce },
    });
    expect(useAuthStore.getState().me).toEqual(me);
    expect(screen.getByText('/orders')).toBeTruthy();
  });

  it('keeps the ordinary sign-in button when One Tap fails', async () => {
    mocks.post.mockRejectedValue(new Error('Sign in failed'));
    renderSignIn();
    const { callback } = mocks.initialize.mock.lastCall![0];
    await act(async () => callback({ credential: 'bad-token' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Sign in failed'));
    expect(useAuthStore.getState().me).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).not.toHaveProperty('disabled', true);
  });

  it('keeps the manual Google redirect and cancels a pending prompt', async () => {
    mocks.post.mockRejectedValue(new Error('Try again'));
    renderSignIn();
    const { callback } = mocks.initialize.mock.lastCall![0];
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    act(() => callback({ credential: 'late-token' }));
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/sign-in/social', {
      provider: 'google',
      callbackURL: window.location.origin + '/orders',
      errorCallbackURL: expect.stringContaining('next=%2Forders'),
    });
    expect(mocks.cancel).toHaveBeenCalled();
  });

  it('does not prompt when deliberately adding another account', () => {
    renderSignIn('/login?add=1');
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  });

  it('dismisses One Tap and ignores delayed credentials after email submit', () => {
    renderSignIn();
    const { callback } = mocks.initialize.mock.lastCall![0];
    fireEvent.click(screen.getByRole('button', { name: 'Email sign in' }));
    act(() => callback({ credential: 'late-token' }));
    expect(mocks.cancel).toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('never starts Google One Tap in the Windows WebView', () => {
    vi.stubGlobal('__RESTORA_DESKTOP__', true);
    renderSignIn();
    expect(mocks.initialize).not.toHaveBeenCalled();
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  });

  it('does not prompt on old server responses without a client ID', () => {
    mocks.providers = { web: ['google'] };
    renderSignIn();
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  });

  it('loads the script only once with StrictMode and cancels on unmount', () => {
    vi.stubGlobal('google', undefined);
    const { unmount } = renderSignIn();
    const scripts = document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]');
    expect(scripts).toHaveLength(1);
    vi.stubGlobal('google', { accounts: { id: { initialize: mocks.initialize, prompt: mocks.prompt, cancel: mocks.cancel } } });
    fireEvent.load(scripts[0]!);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
    unmount();
    expect(mocks.cancel).toHaveBeenCalled();
  });
});

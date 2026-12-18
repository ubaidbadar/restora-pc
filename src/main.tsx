import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, createHashRouter, RouterProvider, useRouteError } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import useAuthStore from './store/auth_store';
import ErrorBoundary from './ui/error_boundary';
import ToastContainer from './ui/toast_container';
import App from './app';
import toast from './utils/toast';

import './index.css';
import type Me from '@shared/me';
import api from './config/api';
import signInProviders from './config/sign_in_providers';
import getCache from './store/get_cache';
import useOutboxStore from './store/outbox_store';
import type OutboxState from './types/outbox_state';
import offlineDb from './utils/offline_db';
import syncOutbox from './utils/sync_outbox';
import { startAppearance } from './utils/apply_appearance';
import isRecoverableSessionError from './utils/is_recoverable_session_error';

// The PC Agent opens the installed PWA through the web+restora protocol.
const routeFromAgentLaunch = (request: string | null): string | undefined => {
  if (!request) return undefined;
  try {
    const launchUrl = new URL(request);
    if (launchUrl.protocol !== 'web+restora:') return undefined;
    return launchUrl.hostname === 'settings' ? '/settings/printers' : '/orders';
  } catch {
    return undefined;
  }
};
// The packaged Windows app keeps /index.html as its file URL and uses hash
// paths so refresh and deep links never bypass the bundled React entrypoint.
const isDesktop = (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true;
const initialAgentRoute = isDesktop ? undefined : routeFromAgentLaunch(new URLSearchParams(window.location.search).get('restoraLaunch'));
if (initialAgentRoute) window.history.replaceState(window.history.state, '', initialAgentRoute);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}


/** A native handoff confirms React actually mounted inside the installed WebView2. */
function NativeStartupReady() {
  useEffect(() => {
    if (!isDesktop) return;
    void import('@tauri-apps/api/core').then(({ invoke }) => invoke('native_desktop_ready')).catch((error) => {
      console.error('Could not confirm the Restora native interface is ready', error);
    });
  }, []);
  return null;
}

const ErrorBoundaryWrapper = () => {
  const error = useRouteError();
  return  <ErrorBoundary error={error} />
}

const router = (isDesktop ? createHashRouter : createBrowserRouter)([
  {
    path: '*',
    element: <App />,
    errorElement: <ErrorBoundaryWrapper />,
  },
]);

// Focus the existing PWA window for native-agent launches, but preserve unsaved work and ordinary deep links.
const launchQueue = (window as Window & {
  launchQueue?: { setConsumer: (consumer: (params: { targetURL: string }) => void) => void };
}).launchQueue;
if (!isDesktop) launchQueue?.setConsumer(({ targetURL }) => {
  if (!targetURL) return;
  try {
    const target = new URL(targetURL);
    if (target.origin !== window.location.origin) return;
    const request = target.searchParams.get('restoraLaunch');
    const path = request
      ? routeFromAgentLaunch(request)
      : target.pathname === '/' && !target.search && !target.hash
        ? undefined
        : `${target.pathname}${target.search}${target.hash}`;
    if (!path) return;
    if (document.querySelector('form[data-dirty="true"]')) {
      if (path === '/settings/printers') toast.info('Your current work is still open. Visit Settings → Printing when you are ready to reconnect this PC.');
      return;
    }
    if (path !== `${window.location.pathname}${window.location.search}${window.location.hash}`) void router.navigate(path);
  } catch {
    // Ignore malformed or external launch targets.
  }
});

// Warm the public sign-in settings for explicit auth routes without delaying session restoration.
const authPath = isDesktop ? window.location.hash.slice(1).split('?')[0] : window.location.pathname;
if (/^\/(login|signup)\/?$/i.test(authPath ?? '')) {
  void signInProviders.load().catch(() => {});
}

// Start: what this device saved last time (the answers screens showed, the outbox), then who is signed in. Without
// internet the last `/me` saved here keeps the person signed in, so the orders screen works offline.
Promise.all([getCache.load(), offlineDb.get<Pick<OutboxState, 'items' | 'savedIds'>>('outbox').then((saved) => saved && useOutboxStore.setState(saved))])
  .then(() => api.get<Me>('/me'))
  .then((res) => useAuthStore.getState().setMe(res.data))
  .catch(async (err) => {
    // A 401 was already handled by the api interceptor (signed out, or a locked terminal).
    if (useAuthStore.getState().me !== undefined) return;
    const recoverable = isRecoverableSessionError(err);
    const saved = recoverable ? await offlineDb.get<Me>('me') : undefined;
    if (recoverable) useOutboxStore.getState().setOnline(false);
    useAuthStore.getState().setMe(saved ?? null);
  })
  .finally(() => void syncOutbox());

startAppearance();

// Who is signed in is kept on the device for the next offline start; signing out forgets it and every saved answer.
useAuthStore.subscribe(() => {
  const { me } = useAuthStore.getState();
  if (me) void offlineDb.set('me', me);
  if (me === null) {
    void offlineDb.set('me', null);
    getCache.clear();
  }
});

// Back online: send what waited. While anything waits, try every 30 seconds too (the online event is not always fired).
let checkingConnection = false;
const recoverConnection = async () => {
  if (checkingConnection || !navigator.onLine || !useAuthStore.getState().me) return;
  checkingConnection = true;
  try {
    if (!useOutboxStore.getState().online) {
      const before = useAuthStore.getState().me;
      const { data } = await api.get<Me>('/me', { timeout: 10_000 });
      if (useAuthStore.getState().me !== before) return;
      useAuthStore.getState().setMe(data);
      useOutboxStore.getState().setOnline(true);
    }
    await syncOutbox();
  } catch {
    // A temporary backend outage may not trigger an operating-system online event.
  } finally { checkingConnection = false; }
};
window.addEventListener('online', () => void recoverConnection());
window.addEventListener('offline', () => useOutboxStore.getState().setOnline(false));
window.setInterval(() => void recoverConnection(), 30_000);


const UPDATE_CHECK_MS = 60 * 60 * 1000;

// The service worker keeps the built app on the device (production only). On the dev server it must not exist: one left
// from a production build on this address would keep serving that old build, so every normal refresh showed old code.
// Tauri loads the React build from its own installer; an old web service worker
// must never override the packaged files, even on an offline cold start.
if (import.meta.env.DEV || isDesktop) {
  void navigator.serviceWorker?.getRegistrations()
    .then((registrations) => registrations.forEach((registration) => void registration.unregister()))
    .catch(() => {});
} else {
  const updateServiceWorker = registerSW({
    onNeedRefresh() {
      toast.info('A new version of Restora is ready.', { label: 'Update', onClick: () => void updateServiceWorker(true) });
    },
    onRegisteredSW(_url, registration) {
      if (registration) window.setInterval(() => void registration.update(), UPDATE_CHECK_MS);
    },
  });
}

createRoot(rootElement).render(
  <StrictMode>
    <NativeStartupReady />
    <ToastContainer />
    <RouterProvider router={router} />
  </StrictMode>,
);

import WindowsGoogle from './windows_google';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import authApi from '../config/auth_api';
import useGet from '../hooks/useGet';
import GoogleIcon from '../icons/google_icon';
import Button from '../ui/button';
import getAxiosMessage from '../utils/get_axios_message';
import toast from '../utils/toast';
import useAuthStore from '../store/auth_store';
import type Me from '@shared/me';

/** Why Google sent them back to sign in (`?error=` from the server), in words. */
const GOOGLE_ERRORS: Record<string, string> = {
  account_not_linked: 'This email already has a Restora account that is not confirmed yet. Sign in with your password and confirm your email first, then Google works too.',
  unable_to_create_user: 'Google has not confirmed this email, so we could not make an account with it. Sign up with your email instead.',
};

interface GoogleIdentity {
  initialize: (options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    auto_select: boolean;
    use_fedcm_for_prompt: boolean;
    nonce: string;
  }) => void;
  prompt: () => void;
  cancel: () => void;
}

type GoogleWindow = Window & { google?: { accounts?: { id: GoogleIdentity } } };
const scriptUrl = 'https://accounts.google.com/gsi/client';

/** One Tap is optional; the regular Google redirect and email form remain available. */
export default function GoogleSignIn({ next, divider = true }: { next: string; divider?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data } = useGet<{ web: string[]; googleClientId?: string }>('/public/sign-in-providers');
  const error = params.get('error');
  const adding = params.get('add') === '1';
  const desktop = (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true;
  const googleEnabled = data?.web?.includes('google');
  const clientId = googleEnabled ? data?.googleClientId : undefined;
  const signing = useRef(false);
  const stopPrompt = useRef<(() => void) | undefined>(undefined);

  const completeOneTap = useEffectEvent(async (credential: string, nonce: string) => {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    try {
      const { data } = await authApi.post<{ me: Me }>('/sign-in/social', {
        provider: 'google',
        idToken: { token: credential, nonce },
      });
      if (!data.me) throw new Error('Google sign-in did not finish. Please try again.');
      useAuthStore.getState().setMe(data.me);
      navigate(next, { replace: true });
    } catch (err) {
      toast.error(getAxiosMessage(err));
    } finally {
      signing.current = false;
      setBusy(false);
    }
  });

  useEffect(() => {
    // Account addition must always let the user choose a different account explicitly.
    if (desktop || !clientId || adding || error || !window.isSecureContext) return;
    const browser = window as GoogleWindow;
    let active = true;
    let identity: GoogleIdentity | undefined;
    const nonce = crypto.randomUUID();
    const stop = () => {
      active = false;
      identity?.cancel();
    };
    stopPrompt.current = stop;
    const initialize = () => {
      if (!active || signing.current) return;
      identity = browser.google?.accounts?.id;
      if (!identity) return;
      try {
        identity.initialize({
          client_id: clientId,
          callback: ({ credential }) => {
            if (!active || !credential) return;
            active = false;
            void completeOneTap(credential, nonce);
          },
          auto_select: false,
          use_fedcm_for_prompt: true,
          nonce,
        });
        identity.prompt();
      } catch {
        // A browser may disallow One Tap. Keep the normal sign-in options.
      }
    };
    // Load Google's official script only on eligible sign-in screens. If it is blocked,
    // the existing button and form work exactly as before.
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existing ?? document.createElement('script');
    if (browser.google?.accounts?.id) initialize();
    else {
      script.addEventListener('load', initialize, { once: true });
      if (!existing) {
        script.src = scriptUrl;
        script.async = true;
        document.head.append(script);
      }
    }
    const onSubmit = (event: Event) => {
      stop();
      if (signing.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('submit', onSubmit, true);
    return () => {
      stop();
      script.removeEventListener('load', initialize);
      document.removeEventListener('submit', onSubmit, true);
      stopPrompt.current = undefined;
    };
  }, [desktop, clientId, adding, error]);

  if (!googleEnabled) return null;
  if (desktop) return <WindowsGoogle next={next} />;

  const signIn = () => {
    if (signing.current) return;
    signing.current = true;
    stopPrompt.current?.();
    setBusy(true);
    return authApi
      .post('/sign-in/social', {
        provider: 'google',
        callbackURL: `${window.location.origin}${next}`,
        errorCallbackURL: `${window.location.origin}${window.location.pathname}?next=${encodeURIComponent(next)}${adding ? '&add=1' : ''}`,
      })
      .then((res) => {
        const url = new URL(res.data.url);
        if (url.origin !== 'https://accounts.google.com') throw new Error('Could not open Google sign-in.');
        window.location.assign(url.href);
      })
      .catch((err) => toast.error(getAxiosMessage(err)))
      .finally(() => {
        signing.current = false;
        setBusy(false);
      });
  };

  return (
    <div className="flex flex-col gap-4">
      {error && error !== 'access_denied' && error !== 'cancelled' && (
        <p role="alert" className="rounded-control border border-danger-200 bg-danger-50 px-3 py-2 text-sm font-medium text-danger-700">
          {GOOGLE_ERRORS[error] ?? 'Google sign-in did not finish. Please try again.'}
        </p>
      )}
      <Button type="button" variant="outline" size="lg" className="w-full" disabled={busy} onClick={signIn}>
        <GoogleIcon />
        {busy ? 'Signing in…' : 'Continue with Google'}
      </Button>
      {divider && <p className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</p>}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import useAuthStore from '../store/auth_store';
import toast from '../utils/toast';
import authApi from '../config/auth_api';
import signInProviders from '../config/sign_in_providers';
import GoogleIcon from '../icons/google_icon';
import Button from '../ui/button';

interface RequestCode {
  user_code: string;
  device_code: string;
  expires_in: number;
  interval: number;
}
type State = { request?: RequestCode; busy?: boolean; error?: string };
const client_id = 'restora-windows';
const page = 'https://app.restora.live/desktop-login';

/** Google stays in the system browser. The one-time device code stays in memory. */
export default function WindowsGoogle({ next, googleEnabled, divider = true }: { next: string; googleEnabled: boolean | undefined; divider?: boolean }) {
  const [state, setState] = useState<State>({});
  const navigate = useNavigate();
  const request = state.request;
  const start = async () => {
    if (state.busy || request || googleEnabled === false) return;
    setState({ busy: true });
    try {
      // The button is available immediately; share any pending configuration request.
      if (googleEnabled === undefined && !(await signInProviders.load()).web?.includes('google')) throw new Error();
      const { data } = await authApi.post<RequestCode>('/device/code', { client_id }, { timeout: 15000 });
      if (!data.device_code || !data.user_code || !Number.isFinite(data.expires_in)) throw new Error();
      setState({ request: data });
      window.open(page, '_blank', 'noopener,noreferrer');
    } catch {
      setState({ error: 'Google sign-in is unavailable. Try again or use your email and password.' });
    }
  };

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const expires = Date.now() + request.expires_in * 1000;
    let delay = Math.max(5, request.interval || 5) * 1000;
    let timer: number;
    const poll = async () => {
      if (Date.now() >= expires) {
        setState({ error: 'The code expired. Start again for a new code.' });
        return;
      }
      try {
        const { data } = await authApi.post('/device/token', {
          client_id, device_code: request.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        }, { signal: controller.signal, timeout: 15000, validateStatus: status => status === 200 || status === 400 || status === 403 || status === 429 });
        if (controller.signal.aborted) return;
        if (data.signedIn === true) {
          if (data.me) {
            useAuthStore.getState().setMe(data.me);
            navigate(next, { replace: true });
          } else {
            // Older servers return only signedIn; refresh the hash route and restore the new cookie.
            window.location.hash = next;
            window.location.reload();
          }
          return;
        }
        if (data.error === 'slow_down') delay += 5000;
        else if (data.error === 'access_denied') return setState({});
        else if (data.error !== 'authorization_pending') {
          setState({ error: 'The request ended. Sign in again to get a new code.' });
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        delay = Math.min(30000, delay + 5000);
      }
      timer = window.setTimeout(poll, delay);
    };
    timer = window.setTimeout(poll, delay);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [request, next, navigate]);

  return (
    <div className="flex flex-col gap-4">
      {request ? (
        <>
          <p>Sign in with your Google account in your browser, then enter this code on the Restora page.</p>
          <strong className="text-center text-2xl tracking-widest" role="status">{request.user_code}</strong>
          <Button type="button" variant="outline" onClick={async () => {
            try {
              await navigator.clipboard.writeText(request.user_code);
              toast.success('Code copied');
            } catch {
              toast.error('Could not copy the code. Type it in your browser.');
            }
          }}>Copy code</Button>
          <Button as="a" href={page} target="_blank" rel="noopener noreferrer" variant="outline">Open browser again</Button>
          <Button type="button" variant="primaryLink" onClick={() => setState({})}>Cancel</Button>
        </>
      ) : (
        <Button type="button" variant="outline" size="lg" className="w-full" disabled={state.busy || googleEnabled === false} onClick={start}>
          <GoogleIcon />{googleEnabled === false ? 'Google sign-in unavailable' : state.busy ? 'Opening browser…' : 'Continue with Google'}
        </Button>
      )}
      {state.error && <p role="status" className="text-sm text-muted">{state.error}</p>}
      {divider && <p className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</p>}
    </div>
  );
}

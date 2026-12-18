import api from './api';

interface SignInProviders {
  web: string[];
  googleClientId?: string;
}

// This public configuration has no account or restaurant data. Keep it briefly in memory
// so boot-time prefetch, login and signup share one request, even during StrictMode.
let cached: { data: SignInProviders; expires: number } | undefined;
let pending: Promise<SignInProviders> | undefined;

const signInProviders = {
  cached() {
    return cached && cached.expires > Date.now() ? cached.data : undefined;
  },
  load() {
    const data = signInProviders.cached();
    if (data) return Promise.resolve(data);
    if (!pending) {
      pending = api.get<SignInProviders>('/public/sign-in-providers', { timeout: 10000 })
        .then(({ data }) => {
          cached = { data, expires: Date.now() + 30000 };
          return data;
        })
        .finally(() => { pending = undefined; });
    }
    return pending;
  },
};

export default signInProviders;

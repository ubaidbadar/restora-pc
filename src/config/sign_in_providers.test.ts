import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ default: { get } }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => vi.useRealTimers());

describe('sign-in provider prefetch', () => {
  it('shares one in-flight request between bootstrap and the login screen, then reuses the answer', async () => {
    const data = { web: ['google'], googleClientId: 'public-client' };
    let resolve!: (result: { data: typeof data }) => void;
    get.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { default: providers } = await import('./sign_in_providers');
    const early = providers.load();
    const login = providers.load();
    expect(login).toBe(early);
    expect(get).toHaveBeenCalledExactlyOnceWith('/public/sign-in-providers', { timeout: 10000 });
    resolve({ data });
    expect(await login).toEqual(data);
    expect(providers.cached()).toEqual(data);
    expect(await providers.load()).toEqual(data);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('refreshes the public configuration after the short cache duration', async () => {
    get.mockResolvedValueOnce({ data: { web: ['google'] } }).mockResolvedValueOnce({ data: { web: [] } });
    const { default: providers } = await import('./sign_in_providers');
    await providers.load();
    vi.advanceTimersByTime(30001);
    expect(providers.cached()).toBeUndefined();
    expect(await providers.load()).toEqual({ web: [] });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failed speculative request; the actual sign-in page can retry', async () => {
    get.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ data: { web: ['google'] } });
    const { default: providers } = await import('./sign_in_providers');
    await expect(providers.load()).rejects.toThrow('Offline');
    expect(providers.cached()).toBeUndefined();
    expect(await providers.load()).toEqual({ web: ['google'] });
    expect(get).toHaveBeenCalledTimes(2);
  });
});

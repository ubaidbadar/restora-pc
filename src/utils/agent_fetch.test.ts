// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import agentFetch from './agent_fetch';

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
});

it('rejects all legacy agent routes without touching fetch on desktop', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
  for (const path of ['/status', '/config', '/print', '/setup/pair', '/printers', '/anything']) {
    await expect(agentFetch(path)).rejects.toThrow('native IPC');
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps browser compatibility', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetch);
  await agentFetch('/status');
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:17777/status', expect.objectContaining({ targetAddressSpace: 'loopback' }));
});

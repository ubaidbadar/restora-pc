// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('keeps the previous browser palette and applies each new choice immediately', async () => {
  localStorage.setItem('restora-appearance', JSON.stringify({ theme: 'emerald', sidebar: 'theme', mode: 'dark' }));
  const { getAppearance, setAppearance } = await import('./apply_appearance');
  expect(getAppearance().theme).toBe('emerald');
  setAppearance({ theme: 'espresso', mode: 'paper' });
  expect(document.documentElement.dataset).toMatchObject({ theme: 'espresso', sidebar: 'theme', mode: 'paper' });
  expect(JSON.parse(localStorage.getItem('restora-appearance')!)).toEqual(getAppearance());
});

it('applies the preference for the session if storage is unavailable', async () => {
  const { getAppearance, setAppearance } = await import('./apply_appearance');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('Storage blocked'); });
  expect(setAppearance({ theme: 'olive' })).toBe(false);
  expect(getAppearance().theme).toBe('olive');
  expect(document.documentElement.dataset.theme).toBe('olive');
});

it('follows the operating system for system mode and keeps paper mode fixed', async () => {
  let dark = true;
  let change = () => {};
  vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener: (_: string, fn: () => void) => { change = fn; } }));
  const { setAppearance, startAppearance } = await import('./apply_appearance');
  startAppearance();
  setAppearance({ mode: 'system' });
  expect(document.documentElement.dataset.mode).toBe('dark');
  dark = false;
  change();
  expect(document.documentElement.dataset.mode).toBe('light');
  setAppearance({ mode: 'paper' });
  dark = true;
  change();
  expect(document.documentElement.dataset.mode).toBe('paper');
});

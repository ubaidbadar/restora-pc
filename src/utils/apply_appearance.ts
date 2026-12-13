import THEMES, { type ThemeName } from '../constants/themes';

export interface DeviceAppearance {
  theme: ThemeName;
  mode: 'light' | 'paper' | 'dark' | 'system';
  sidebar: 'plain' | 'theme';
}

// Reuse the existing local key so an upgrade preserves the colours last used on this browser.
const KEY = 'restora-appearance';
const defaults: DeviceAppearance = { theme: 'indigo', mode: 'light', sidebar: 'plain' };

function readAppearance(): DeviceAppearance {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      theme: THEMES.find(theme => theme.value === value.theme)?.value ?? defaults.theme,
      mode: ['light', 'dark', 'paper', 'system'].includes(value.mode) ? value.mode : defaults.mode,
      sidebar: value.sidebar === 'theme' ? 'theme' : 'plain',
    };
  } catch {
    return defaults;
  }
}

let current = readAppearance();
const listeners = new Set<() => void>();
export const getAppearance = () => current;
export function subscribeAppearance(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getAppearanceMode() {
  return current.mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : current.mode;
}

function paint() {
  const root = document.documentElement;
  root.dataset.theme = current.theme;
  root.dataset.mode = getAppearanceMode();
  root.dataset.sidebar = current.sidebar;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
  listeners.forEach(listener => listener());
}

function update(appearance: DeviceAppearance) {
  current = appearance;
  paint();
}

export function setAppearance(change: Partial<DeviceAppearance>) {
  update({ ...current, ...change });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
    return true;
  } catch {
    return false;
  }
}

export function startAppearance() {
  paint();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  window.addEventListener('storage', event => {
    if (event.storageArea === window.localStorage && (event.key === KEY || event.key === null)) update(readAppearance());
  });
}

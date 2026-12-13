import { Check } from 'lucide-react';
import type { DeviceAppearance, getAppearanceMode } from '../../../utils/apply_appearance';
import THEMES, { type ThemeName } from '../../../constants/themes';

interface ThemeCardsProps {
  value: ThemeName;
  mode: ReturnType<typeof getAppearanceMode>;
  sidebar: DeviceAppearance['sidebar'];
  onChange: (theme: ThemeName) => void;
}

/** A dash of a screen in a preview: a line of text, or a button. */
const line = 'block h-1.5 rounded-pill';

/** Show each palette in the device's selected display and sidebar modes. */
export default function ThemeCards({ value, mode, sidebar, onChange }: ThemeCardsProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Theme</legend>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3">
        {THEMES.map((theme) => (
          <label
            key={theme.value}
            className="group relative flex cursor-pointer flex-col overflow-hidden rounded-card border border-border bg-surface transition-colors hover:border-border-strong has-checked:border-primary has-checked:shadow-[inset_0_0_0_1px_var(--color-primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
          >
            <input type="radio" value={theme.value} className="sr-only" name="theme" checked={theme.value === value} onChange={() => onChange(theme.value)} />
            <span aria-hidden data-theme={theme.value} data-mode={mode} data-sidebar={sidebar} className="appearance-preview flex h-16 bg-canvas sm:h-20">
              <span className="appearance-sidebar flex w-1/3 flex-col gap-1.5 border-e border-border bg-surface p-2 sm:p-2.5">
                <span className="block h-2.5 rounded-chip bg-primary" />
                <span className={`${line} bg-muted/35`} />
                <span className={`${line} w-2/3 bg-muted/35`} />
              </span>
              <span className="flex min-w-0 flex-1 p-2 sm:p-2.5">
                <span className="flex w-full flex-col gap-1.5 rounded-small border border-border bg-surface p-2">
                  <span className={`${line} w-3/4 bg-muted/35`} />
                  <span className="mt-auto block h-3 w-1/2 rounded-chip bg-primary" />
                </span>
              </span>
            </span>
            <span className="flex min-h-11 items-center gap-2 border-t border-border px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-semibold text-ink">{theme.label}</span>
                <span className="block text-xs text-muted">{theme.mood}</span>
              </span>
              <span className="hidden size-5 items-center justify-center rounded-pill bg-primary text-on-primary group-has-checked:flex">
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

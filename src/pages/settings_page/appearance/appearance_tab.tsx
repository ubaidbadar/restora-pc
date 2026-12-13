import { useSyncExternalStore } from 'react';
import SectionCard from '../../../components/section_card';
import Tabs from '../../../ui/tabs';
import { getAppearance, getAppearanceMode, setAppearance, subscribeAppearance, type DeviceAppearance } from '../../../utils/apply_appearance';
import toast from '../../../utils/toast';
import ThemeCards from './theme_cards';

const MODES = [
  { value: 'light' as const, label: 'Light' },
  { value: 'paper' as const, label: 'Paper' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'system' as const, label: 'Follow device' },
];
const SIDEBARS = [
  { value: 'plain' as const, label: 'Plain' },
  { value: 'theme' as const, label: 'Theme colour' },
];

export default function AppearanceTab() {
  const appearance = useSyncExternalStore(subscribeAppearance, getAppearance);
  const mode = useSyncExternalStore(subscribeAppearance, getAppearanceMode);
  function change(preference: Partial<DeviceAppearance>) {
    if (!setAppearance(preference)) toast.warning('Appearance applied for this session. Browser storage is unavailable.');
  }
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title="Display" description="Paper mode changes the app’s colours on screen. Invoice printing has its own preview in Restaurant settings." wide>
        <div className="flex flex-col gap-5">
          <Tabs name="display-mode" label="Display mode" options={MODES} value={appearance.mode} onChange={mode => change({ mode })} showLabel wrap />
          <div className="hidden lg:block">
            <Tabs name="sidebar" label="Desktop sidebar" options={SIDEBARS} value={appearance.sidebar} onChange={sidebar => change({ sidebar })} showLabel />
          </div>
        </div>
      </SectionCard>
      <SectionCard title="Colour palette" wide>
        <ThemeCards mode={mode} sidebar={appearance.sidebar} value={appearance.theme} onChange={theme => change({ theme })} />
      </SectionCard>
    </div>
  );
}

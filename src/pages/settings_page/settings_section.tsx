import useWorkplace from '../../hooks/useWorkplace';
import useAuthStore from '../../store/auth_store';
import InvoiceSettingsForm from './invoice_settings_form';
import SettingsForm, { type SettingsFormSectionName } from './settings_form';

export type SettingsSectionName = SettingsFormSectionName | 'invoices';

interface SettingsSectionProps {
  section: SettingsSectionName;
}

/**
 * Restaurant settings come straight from /me (no request); the name and logo come from the workplace.
 * Each settings page saves only its own group and updates the shared workplace settings.
 */
export default function SettingsSection({ section }: SettingsSectionProps) {
  const { settings, restaurant } = useWorkplace()!;
  const values = { ...settings, restaurantName: restaurant.name, logo: restaurant.logo };
  const onSaved = useAuthStore.getState().setSettings;

  if (section === 'invoices') {
    return <InvoiceSettingsForm key={`${restaurant._id}-invoices`} settings={values} onSaved={onSaved} />;
  }

  return <SettingsForm key={`${restaurant._id}-${section}`} settings={values} section={section} onSaved={onSaved} />;
}

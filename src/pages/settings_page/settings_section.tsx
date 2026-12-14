import useWorkplace from '../../hooks/useWorkplace';
import useAuthStore from '../../store/auth_store';
import InvoiceSettingsForm from './invoice_settings_form';
import KitchenSettingsForm from './kitchen_settings_form';
import SettingsForm, { type SettingsFormSectionName } from './settings_form';

export type SettingsSectionName = SettingsFormSectionName | 'kitchen-receipt' | 'customer-receipt';

interface SettingsSectionProps {
  section: SettingsSectionName;
}

export default function SettingsSection({ section }: SettingsSectionProps) {
  const { settings, restaurant } = useWorkplace()!;
  const values = { ...settings, restaurantName: restaurant.name, logo: restaurant.logo };
  const onSaved = useAuthStore.getState().setSettings;
  const key = section === 'restaurant'
    ? JSON.stringify([restaurant._id, restaurant.name, restaurant.logo])
    : section === 'kitchen-receipt'
      ? JSON.stringify([restaurant._id, settings.kitchen?.layout ?? 'standard'])
      : section === 'customer-receipt'
        ? JSON.stringify([restaurant._id, settings.receipt ?? {}])
        : JSON.stringify([restaurant._id, settings.taxByPaymentMethod]);

  if (section === 'customer-receipt') {
    return <InvoiceSettingsForm key={key} settings={values} onSaved={onSaved} />;
  }
  if (section === 'kitchen-receipt') {
    return <KitchenSettingsForm key={key} settings={values} onSaved={onSaved} />;
  }
  return <SettingsForm key={key} settings={values} section={section} onSaved={onSaved} />;
}

import api from '../../config/api';
import SectionCard from '../../components/section_card';
import TaxFields from '../../components/tax_fields';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsFormSectionName = keyof typeof schemas;

interface SettingsFormProps {
  settings: Settings;
  section: SettingsFormSectionName;
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  const defaultValues = section === 'restaurant'
    ? { restaurantName: settings.restaurantName, logo: settings.logo }
    : { taxByPaymentMethod: settings.taxByPaymentMethod };

  return (
    <Form
      key={JSON.stringify(defaultValues)}
      schema={schemas[section]}
      defaultValues={defaultValues}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        let changes = data;
        if (section === 'restaurant') {
          changes = {
            ...(data.restaurantName !== settings.restaurantName && { restaurantName: data.restaurantName }),
            ...(data.logo !== settings.logo && { logo: data.logo ?? null }),
          };
          if (!Object.keys(changes).length) return onReset();
        }

        return api
          .patch('/settings', changes)
          .then((res) => {
            onSuccess('');
            toast.success('Settings saved');
            onSaved(res.data);
          })
          .catch(onError);
      }}
      component={(props) => section === 'tax' ? (
        <SectionCard
          title="Tax by payment method"
          hideTitleOnMobile
          description="The percentage added to an order, picked by how the customer pays. Check these with your accountant."
          footer={<SaveBar control={props.control} loading={props.loading} error={props.error} />}
        >
          <TaxFields register={props.register} errors={props.errors} />
        </SectionCard>
      ) : (
        <SectionCard
          title="Restaurant details"
          hideTitleOnMobile
          description="Manage the name and logo shown across Restora and on customer invoices."
          footer={<SaveBar control={props.control} loading={props.loading} error={props.error} />}
        >
          <RestaurantFields {...props} />
        </SectionCard>
      )}
    />
  );
}

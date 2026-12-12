import api from '../../config/api';
import SectionCard from '../../components/section_card';
import TaxFields from '../../components/tax_fields';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import ReceiptPreview from './receipt_preview';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true, receipt: true }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsSectionName = keyof typeof schemas;

interface SettingsFormProps {
  settings: Settings;
  section: SettingsSectionName;
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  const receiptDefaults = { ntn: '', strn: '', footer: '', showVerificationQr: false, ...settings.receipt };

  return (
    <Form
      schema={schemas[section]}
      defaultValues={{ ...settings, receipt: receiptDefaults }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        let changes = data;
        if (section === 'restaurant') {
          const receipt = Object.fromEntries(
            (Object.keys(receiptDefaults) as (keyof typeof receiptDefaults)[])
              .filter((key) => data.receipt?.[key] !== receiptDefaults[key])
              .map((key) => [key, data.receipt?.[key]]),
          );
          changes = {
            ...(data.restaurantName !== settings.restaurantName && { restaurantName: data.restaurantName }),
            ...(data.logo !== settings.logo && { logo: data.logo ?? null }),
            ...(Object.keys(receipt).length > 0 && { receipt }),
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
      component={(props) => {
        const footer = <SaveBar control={props.control} loading={props.loading} requireChanges={section === 'restaurant'} />;
        const error = props.error && <p role="alert" className="mt-4 text-sm text-danger-700">{props.error}</p>;

        if (section === 'tax') {
          return (
            <SectionCard title="Tax by payment method" description="The percentage added to an order, picked by how the customer pays. Check these with your accountant." footer={footer}>
              <TaxFields register={props.register} errors={props.errors} />
              {error}
            </SectionCard>
          );
        }

        return (
          <div className="flex flex-col xl:flex-row lg:flex-col md:flex-row gap-6">
            <SectionCard className='flex-1' wide title="Restaurant details" footer={footer}>
              <RestaurantFields {...props} />
              {error}
            </SectionCard>
            <ReceiptPreview control={props.control} />
          </div>
        );
      }}
    />
  );
}

import api from '../../config/api';
import SectionCard from '../../components/section_card';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import TaxFields from '../../components/tax_fields';
import toast from '../../utils/toast';
import InvoiceFields from './invoice_fields';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true }),
  invoices: settingsSchema.pick({ receipt: true }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsSectionName = keyof typeof schemas;

const SECTIONS: Record<SettingsSectionName, { title: string; description: string }> = {
  restaurant: { title: 'Restaurant details', description: 'Your logo and name, as customers see them on receipts.' },
  invoices: { title: 'Invoice settings', description: 'Choose what appears on customer invoices across your branches. Leave optional lines blank to omit them.' },
  tax: { title: 'Tax by payment method', description: 'The percentage added to an order, picked by how the customer pays. Check these with your accountant.' },
};

interface SettingsFormProps {
  settings: Settings;
  /** Which part of the settings this tab shows. */
  section: SettingsSectionName;
  /** Receives the saved settings. */
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  return (
    <Form
      schema={schemas[section]}
      // Every field the form shows has a starting value, so a section that nobody touched is not "unsaved"
      // (a receipt line that was never set would otherwise start as undefined and read back as '').
      defaultValues={{ ...settings, receipt: { ntn: '', strn: '', footer: '', showVerificationQr: false, ...settings.receipt } }}
      noValidate
      onSubmit={({ data, onSuccess, onError }) => {
        api
          .patch('/settings', data)
          .then((res) => {
            onSuccess('');
            toast.success('Settings saved');
            onSaved(res.data);
          })
          .catch(onError);
      }}
      component={(props) => (
        <SectionCard {...SECTIONS[section]} footer={<SaveBar control={props.control} loading={props.loading} requireChanges={section === 'invoices'} />}>
          {section === 'restaurant' && <RestaurantFields {...props} />}
          {section === 'invoices' && <InvoiceFields {...props} />}
          {section === 'tax' && <TaxFields register={props.register} errors={props.errors} />}
          {props.error && <p role="alert" className="mt-4 text-sm text-danger-700">{props.error}</p>}
        </SectionCard>
      )}
    />
  );
}

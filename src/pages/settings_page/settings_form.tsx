import { useRef, useState } from 'react';
import Tabs from '../../ui/tabs';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import TaxFields from '../../components/tax_fields';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import ReceiptPreview from './receipt_preview';
import KitchenPreview from './kitchen_preview';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true, receipt: true, kitchen: true }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsSectionName = keyof typeof schemas;

interface SettingsFormProps {
  settings: Settings;
  section: SettingsSectionName;
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  const [panel, setPanel] = useState<'details' | 'preview'>('details');
  const [previewKind, setPreviewKind] = useState<'invoice' | 'kitchen'>('invoice');
  const panels = useRef<HTMLDivElement>(null);
  const receiptDefaults = { ntn: '', strn: '', footer: '', showVerificationQr: false, ...settings.receipt };
  const kitchenDefaults = { layout: settings.kitchen?.layout ?? 'standard' as const };

  return (
    <Form
      schema={schemas[section]}
      defaultValues={{ ...settings, receipt: receiptDefaults, kitchen: kitchenDefaults }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        let changes = data;
        if (section === 'restaurant') {
          const receipt = Object.fromEntries(
            (Object.keys(receiptDefaults) as (keyof typeof receiptDefaults)[])
              .filter((key) => data.receipt?.[key] !== receiptDefaults[key])
              .map((key) => [key, data.receipt?.[key]]),
          );
          const kitchen = Object.fromEntries(
            (Object.keys(kitchenDefaults) as (keyof typeof kitchenDefaults)[])
              .filter((key) => data.kitchen?.[key] !== kitchenDefaults[key])
              .map((key) => [key, data.kitchen?.[key]]),
          );
          changes = {
            ...(data.restaurantName !== settings.restaurantName && { restaurantName: data.restaurantName }),
            ...(data.logo !== settings.logo && { logo: data.logo ?? null }),
            ...(Object.keys(receipt).length > 0 && { receipt }),
            ...(Object.keys(kitchen).length > 0 && { kitchen }),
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
        const error = props.error && <p role="alert" className="mt-4 text-sm text-danger-700">{props.error}</p>;

        if (section === 'tax') {
          return (
            <SectionCard title="Tax by payment method" description="The percentage added to an order, picked by how the customer pays. Check these with your accountant." footer={<SaveBar control={props.control} loading={props.loading} />}>
              <TaxFields register={props.register} errors={props.errors} />
              {error}
            </SectionCard>
          );
        }

        return (
          <div ref={panels} className="@container/restaurant">
            <div className="sticky top-0 z-20 bg-canvas py-2 @min-[44rem]/restaurant:hidden">
              <Tabs<'details' | 'preview'>
                name="restaurant-panel" label="Restaurant settings" value={panel} fill wrap equal
                options={[{ value: 'details', label: 'Details' }, { value: 'preview', label: 'Print preview' }]}
                onChange={next => {
                  setPanel(next);
                  if (panels.current && panels.current.getBoundingClientRect().top < 0) {
                    panels.current.scrollIntoView({ block: 'start' });
                  }
                }}
              />
            </div>
            <div className="grid gap-6 @min-[44rem]/restaurant:grid-cols-[minmax(0,1fr)_min(46%,26rem)]">
              <SectionCard className={`min-w-0 flex-col [&>footer]:mt-auto @min-[44rem]/restaurant:flex ${panel === 'details' ? 'flex' : 'hidden'}`} wide compactHeader title="Restaurant details"
                action={<SaveBar control={props.control} loading={props.loading} requireChanges placement="header" />}
                footer={<SaveBar control={props.control} loading={props.loading} requireChanges />}>
                <RestaurantFields {...props} />
                {error}
              </SectionCard>
              <div className={`min-w-0 @min-[44rem]/restaurant:block ${panel === 'preview' ? '' : 'hidden'}`}>
                <div className="mb-3">
                  <Tabs<'invoice' | 'kitchen'>
                    name="print-preview-kind"
                    label="Print preview type"
                    value={previewKind}
                    fill
                    wrap
                    equal
                    options={[{ value: 'invoice', label: 'Invoice' }, { value: 'kitchen', label: 'Kitchen' }]}
                    onChange={setPreviewKind}
                  />
                </div>
                {previewKind === 'invoice'
                  ? <ReceiptPreview control={props.control} />
                  : <KitchenPreview control={props.control} />}
              </div>
            </div>
          </div>
        );
      }}
    />
  );
}

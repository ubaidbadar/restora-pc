import { useRef, useState } from 'react';
import Tabs from '../../ui/tabs';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import TaxFields from '../../components/tax_fields';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import KitchenPreview, { useKitchenPreviewOptions } from './kitchen_preview';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true, kitchen: true }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsFormSectionName = keyof typeof schemas;

interface SettingsFormProps {
  settings: Settings;
  section: SettingsFormSectionName;
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  const preview = useKitchenPreviewOptions();
  const [details, setDetails] = useState(true);
  const [revision, setRevision] = useState(0);
  const panels = useRef<HTMLDivElement>(null);
  const kitchenDefaults = { layout: settings.kitchen?.layout ?? 'standard' as const };

  const showPanel = (next: 'details' | 'kitchen') => {
    setDetails(next === 'details');
    if (panels.current && panels.current.getBoundingClientRect().top < 0) {
      panels.current.scrollIntoView({ block: 'start' });
    }
  };

  return (
    <Form
      key={`${settings.updatedAt}-${revision}`}
      onValidationError={section === 'restaurant' ? () => showPanel('details') : undefined}
      schema={schemas[section]}
      defaultValues={{ ...settings, kitchen: kitchenDefaults }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        let changes = data;
        if (section === 'restaurant') {
          const kitchen = Object.fromEntries(
            (Object.keys(kitchenDefaults) as (keyof typeof kitchenDefaults)[])
              .filter((key) => data.kitchen?.[key] !== kitchenDefaults[key])
              .map((key) => [key, data.kitchen?.[key]]),
          );
          changes = {
            ...(data.restaurantName !== settings.restaurantName && { restaurantName: data.restaurantName }),
            ...(data.logo !== settings.logo && { logo: data.logo ?? null }),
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
          <div ref={panels} className="@container/settings">
            <div className="sticky top-0 z-20 bg-canvas py-2 @min-[44rem]/settings:hidden">
              <Tabs<'details' | 'kitchen'> name="restaurant-panel" label="Restaurant settings" fill wrap equal
                className="[&_label]:px-1" value={details ? 'details' : 'kitchen'}
                options={[{ value: 'details', label: 'Details' }, { value: 'kitchen', label: 'Kitchen' }]} onChange={showPanel} />
            </div>
            <div inert={props.loading} className="grid min-w-0 gap-6 @min-[44rem]/settings:grid-cols-[minmax(0,1fr)_min(46%,26rem)]">
              <div className={`min-w-0 @min-[44rem]/settings:block ${details ? '' : 'hidden'}`}>
                <SectionCard wide compactHeader className="@min-[44rem]/settings:[&>header]:min-h-18" title="Restaurant details">
                  <RestaurantFields {...props} />
                </SectionCard>
              </div>
              <div className={`min-w-0 @min-[44rem]/settings:block ${details ? 'hidden' : ''}`}>
                <KitchenPreview control={props.control} options={preview} />
              </div>
            </div>
            <SaveBar control={props.control} loading={props.loading} error={props.error} discard={() => setRevision(value => value + 1)} />
          </div>
        );
      }}
    />
  );
}

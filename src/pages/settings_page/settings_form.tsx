import { useRef, useState } from 'react';
import { z } from 'zod';
import { getBrowserPaperWidth, getReceiptLayout, setBrowserPaperWidth, setReceiptLayout } from '../../utils/browser_paper_width';
import Tabs from '../../ui/tabs';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import TaxFields from '../../components/tax_fields';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import ReceiptPreview, { previewOptions, usePreviewOptions, type PreviewKind } from './receipt_preview';
import RestaurantFields from './restaurant_fields';
import SaveBar from './save_bar';

const schemas = {
  restaurant: settingsSchema.pick({ restaurantName: true, logo: true, receipt: true, kitchen: true }).extend({
    printPreferences: z.object({ paper: z.enum(['58', '80']), layout: z.enum(['light', 'professional']) }),
  }),
  tax: settingsSchema.pick({ taxByPaymentMethod: true }),
};
export type SettingsSectionName = keyof typeof schemas;

interface SettingsFormProps {
  settings: Settings;
  section: SettingsSectionName;
  onSaved: (settings: Settings) => void;
}

export default function SettingsForm({ settings, section, onSaved }: SettingsFormProps) {
  const preview = usePreviewOptions();
  const [details, setDetails] = useState(true);
  const [revision, setRevision] = useState(0);
  const panels = useRef<HTMLDivElement>(null);
  const showPanel = (next: 'details' | PreviewKind) => {
    setDetails(next === 'details');
    if (next !== 'details') preview.setKind(next);
    if (panels.current && panels.current.getBoundingClientRect().top < 0) {
      panels.current.scrollIntoView({ block: 'start' });
    }
  };
  const receiptDefaults = { ntn: '', strn: '', footer: '', showVerificationQr: false, ...settings.receipt };
  const kitchenDefaults = { layout: settings.kitchen?.layout ?? 'standard' as const };
  const printPreferences = { paper: getBrowserPaperWidth(), layout: getReceiptLayout() };

  return (
    <Form
      key={`${settings.updatedAt}-${revision}`}
      onValidationError={section === 'restaurant' ? () => showPanel('details') : undefined}
      schema={schemas[section]}
      defaultValues={{ ...settings, receipt: receiptDefaults, kitchen: kitchenDefaults, printPreferences }}
      noValidate
      onSubmit={async ({ data, onSuccess, onError }) => {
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
        }
        try {
          const res = Object.keys(changes).length ? await api.patch('/settings', changes) : undefined;
          if (section === 'restaurant') {
            if (data.printPreferences.paper !== printPreferences.paper) setBrowserPaperWidth(data.printPreferences.paper);
            if (data.printPreferences.layout !== printPreferences.layout) setReceiptLayout(data.printPreferences.layout);
          }
          if (res) onSaved(res.data);
          onSuccess('');
          toast.success('Settings saved');
          setRevision(n => n + 1);
        } catch (error) {
          onError(error);
        }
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
            <div className="sticky top-0 z-20 bg-canvas py-2 lg:@min-[44rem]/restaurant:hidden">
              <Tabs<'details' | PreviewKind> name="restaurant-panel" label="Restaurant settings" fill wrap equal
                className="[&_label]:min-h-control [&_label]:px-1" value={details ? 'details' : preview.kind}
                options={[{ value: 'details', label: 'Details' }, ...previewOptions]} onChange={showPanel} />
            </div>
            <div inert={props.loading} className="grid min-w-0 items-start gap-4 lg:gap-6 lg:@min-[44rem]/restaurant:grid-cols-[minmax(0,1fr)_min(46%,26rem)]">
              <div className={`min-w-0 lg:@min-[44rem]/restaurant:block ${details ? '' : 'hidden'}`}>
                <SectionCard wide compactHeader className="lg:@min-[44rem]/restaurant:[&>header]:min-h-18" title="Restaurant details">
                  <RestaurantFields {...props} />
                </SectionCard>
              </div>
              <div className={`min-w-0 lg:@min-[44rem]/restaurant:block ${details ? 'hidden' : ''}`}>
                <ReceiptPreview control={props.control} options={preview} />
              </div>
            </div>
            <SaveBar control={props.control} loading={props.loading} error={props.error} discard={() => setRevision(n => n + 1)} />
          </div>
        );
      }}
    />
  );
}

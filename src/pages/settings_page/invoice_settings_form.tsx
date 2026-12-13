import { useRef, useState } from 'react';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import Tabs from '../../ui/tabs';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import toast from '../../utils/toast';
import InvoiceFields from './invoice_fields';
import ReceiptPreview, { useInvoicePreviewOptions } from './receipt_preview';
import SaveBar from './save_bar';

const schema = settingsSchema.pick({ receipt: true });

interface InvoiceSettingsFormProps {
  settings: Settings;
  onSaved: (settings: Settings) => void;
}

export default function InvoiceSettingsForm({ settings, onSaved }: InvoiceSettingsFormProps) {
  const preview = useInvoicePreviewOptions();
  const [details, setDetails] = useState(true);
  const [revision, setRevision] = useState(0);
  const panels = useRef<HTMLDivElement>(null);
  const receiptDefaults = { ntn: '', strn: '', footer: '', showVerificationQr: false, ...settings.receipt };

  const showPanel = (next: 'details' | 'preview') => {
    setDetails(next === 'details');
    if (panels.current && panels.current.getBoundingClientRect().top < 0) {
      panels.current.scrollIntoView({ block: 'start' });
    }
  };

  return (
    <Form
      key={`${settings.updatedAt}-${revision}`}
      schema={schema}
      defaultValues={{ ...settings, receipt: receiptDefaults }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        const receipt = Object.fromEntries(
          (Object.keys(receiptDefaults) as (keyof typeof receiptDefaults)[])
            .filter((key) => data.receipt?.[key] !== receiptDefaults[key])
            .map((key) => [key, data.receipt?.[key]]),
        );
        if (!Object.keys(receipt).length) return onReset();

        return api
          .patch('/settings', { receipt })
          .then((res) => {
            onSuccess('');
            toast.success('Settings saved');
            onSaved(res.data);
          })
          .catch(onError);
      }}
      component={(props) => (
        <div ref={panels} className="@container/settings">
          <div className="sticky top-0 z-20 bg-canvas py-2 @min-[44rem]/settings:hidden">
            <Tabs<'details' | 'preview'> name="invoice-panel" label="Invoice settings" fill wrap equal
              className="[&_label]:px-1" value={details ? 'details' : 'preview'}
              options={[{ value: 'details', label: 'Details' }, { value: 'preview', label: 'Preview' }]} onChange={showPanel} />
          </div>
          <div inert={props.loading} className="grid min-w-0 gap-6 @min-[44rem]/settings:grid-cols-[minmax(0,1fr)_minmax(20rem,0.85fr)]">
            <div className={`min-w-0 @min-[44rem]/settings:block ${details ? '' : 'hidden'}`}>
              <SectionCard title="Invoice settings" description="Choose what appears on customer invoices across all branches. Restaurant name, logo and branch details are managed separately.">
                <InvoiceFields {...props} />
              </SectionCard>
            </div>
            <div className={`min-w-0 @min-[44rem]/settings:block ${details ? 'hidden' : ''}`}>
              <ReceiptPreview control={props.control} options={preview} />
            </div>
          </div>
          <SaveBar control={props.control} loading={props.loading} error={props.error} discard={() => setRevision((value) => value + 1)} />
        </div>
      )}
    />
  );
}

import { Printer } from 'lucide-react';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import type FormComponentProps from '../../types/form_component_props';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import Button from '../../ui/button';
import toast from '../../utils/toast';
import InvoiceFields from './invoice_fields';
import ReceiptPreview, { useInvoicePreview, useInvoicePreviewOptions } from './receipt_preview';
import SaveBar from './save_bar';

const schema = settingsSchema.pick({ receipt: true });

interface InvoiceSettingsFormProps {
  settings: Settings;
  onSaved: (settings: Settings) => void;
}

interface InvoiceSettingsContentProps {
  props: FormComponentProps;
  settings: Settings;
  options: ReturnType<typeof useInvoicePreviewOptions>;
}

function InvoiceSettingsContent({ props, settings, options }: InvoiceSettingsContentProps) {
  const { html, printing, printSample } = useInvoicePreview(props.control, options, settings);

  return (
    <SectionCard
      wide
      title="Invoice settings"
      description="Choose what appears on customer invoices across all branches. Restaurant name, logo and branch details are managed separately."
      footer={
        <>
          <Button type="button" variant="secondary" icon={Printer} disabled={printing} aria-busy={printing} onClick={printSample}>
            {printing ? 'Printing…' : 'Print sample'}
          </Button>
          <SaveBar control={props.control} loading={props.loading} error={props.error} />
        </>
      }
    >
      <div className="@container/invoice">
        <div className="grid min-w-0 gap-6 @min-[44rem]/invoice:grid-cols-[minmax(0,1fr)_minmax(20rem,0.85fr)]">
          <div className="min-w-0">
            <InvoiceFields {...props} />
          </div>
          <div className="min-w-0">
            <ReceiptPreview html={html} options={options} />
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

export default function InvoiceSettingsForm({ settings, onSaved }: InvoiceSettingsFormProps) {
  const options = useInvoicePreviewOptions();
  const receiptDefaults = {
    ntn: '',
    strn: '',
    footer: '',
    showVerificationQr: false,
    ...settings.receipt,
  };

  return (
    <Form
      key={JSON.stringify(receiptDefaults)}
      schema={schema}
      defaultValues={{ receipt: receiptDefaults }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        const receipt = Object.fromEntries(
          (Object.keys(receiptDefaults) as (keyof typeof receiptDefaults)[])
            .filter(key => data.receipt?.[key] !== receiptDefaults[key])
            .map(key => [key, data.receipt?.[key]]),
        );
        if (!Object.keys(receipt).length) return onReset();

        return api
          .patch('/settings', { receipt })
          .then(res => {
            onSuccess('');
            toast.success('Settings saved');
            onSaved(res.data);
          })
          .catch(onError);
      }}
      component={props => <InvoiceSettingsContent props={props} settings={settings} options={options} />}
    />
  );
}

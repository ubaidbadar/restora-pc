import { Printer } from 'lucide-react';
import { useState } from 'react';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import type FormComponentProps from '../../types/form_component_props';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import Button from '../../ui/button';
import Select from '../../ui/select';
import Tabs from '../../ui/tabs';
import Toggle from '../../ui/toggle';
import fieldError from '../../utils/field_error';
import toast from '../../utils/toast';
import PAYMENT_LABELS from '../../constants/payment_labels';
import PAYMENT_METHODS from '../../constants/payment_methods';
import type PaymentMethod from '../../types/payment_method';
import { setBrowserPaperWidth, setReceiptLayout, type BrowserPaperWidth, type ReceiptLayout } from '../../utils/browser_paper_width';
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
  const [mobileView, setMobileView] = useState<'edit' | 'preview'>('edit');

  return (
    <SectionCard
      title="Customer Receipt"
      hideTitleOnMobile
      hideDescriptionOnMobile
      mobileHeaderAction
      action={
        <div className="w-full @min-[43rem]/card:hidden">
          <Tabs<'edit' | 'preview'>
            name="customer-receipt-mobile-view"
            label="Customer receipt view"
            value={mobileView}
            onChange={setMobileView}
            fill
            equal
            options={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]}
          />
        </div>
      }
      description="Choose what appears on customer receipts across all branches. Restaurant name, logo and branch details are managed on the Restaurant page."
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
        <div className="grid min-w-0 gap-6 @min-[40rem]/invoice:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
          <div className={`min-w-0 ${mobileView === 'edit' ? 'block' : 'hidden'} @min-[40rem]/invoice:block`}>
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-wrap gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem] @min-[22rem]/invoice:[&_label]:px-2 @min-[22rem]/invoice:[&_label]:text-sm">
                <Tabs<BrowserPaperWidth>
                  name="invoice-preview-paper"
                  label="Paper width"
                  fill
                  wrap
                  className="grow"
                  value={options.paper}
                  options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
                  onChange={next => {
                    try {
                      setBrowserPaperWidth(next);
                      options.setPaper(next);
                    } catch {
                      toast.error('Could not save paper width.');
                    }
                  }}
                />
                <Tabs<ReceiptLayout>
                  name="invoice-preview-style"
                  label="Invoice style"
                  fill
                  wrap
                  className="grow"
                  value={options.layout}
                  options={[{ value: 'light', label: 'Light' }, { value: 'professional', label: 'Professional' }]}
                  onChange={next => {
                    try {
                      setReceiptLayout(next);
                      options.setLayout(next);
                    } catch {
                      toast.error('Could not save invoice style.');
                    }
                  }}
                />
              </div>
              <InvoiceFields {...props} />
              <div className="flex flex-col gap-1">
                <Toggle label="Invoice verification QR" aria-describedby="receipt-qr-help" {...props.register('receipt.showVerificationQr')} error={fieldError(props.errors, 'receipt.showVerificationQr')} />
                <p id="receipt-qr-help" className="text-sm text-muted">Add a code customers can scan to verify their invoice online.</p>
              </div>
            </div>
          </div>
          <div className={`min-w-0 ${mobileView === 'preview' ? 'block' : 'hidden'} @min-[40rem]/invoice:block`}>
            <div className="mb-3 flex justify-end">
              <div className="w-full max-w-48">
                <Select
                  aria-label="Preview payment"
                  className="w-full"
                  value={options.paymentMethod}
                  onChange={event => options.setPaymentMethod(event.target.value as PaymentMethod)}
                  options={PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }))}
                />
              </div>
            </div>
            <ReceiptPreview html={html} paper={options.paper} />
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

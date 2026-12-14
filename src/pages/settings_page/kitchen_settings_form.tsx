import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useController } from 'react-hook-form';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { buildKitchenPrintHtml } from '../../utils/kitchen_print';
import type { BrowserPaperWidth } from '../../utils/browser_paper_width';
import type { TicketSample } from './kitchen_sample';
import kitchenSample from './kitchen_sample';
import printSampleKitchen from '../../utils/print_sample_kitchen';
import api from '../../config/api';
import SectionCard from '../../components/section_card';
import type FormComponentProps from '../../types/form_component_props';
import settingsSchema from '../../constants/settings_schema';
import type Settings from '../../types/settings';
import Form from '../../ui/form';
import Button from '../../ui/button';
import Tabs from '../../ui/tabs';
import toast from '../../utils/toast';
import KitchenPreview from './kitchen_preview';
import SaveBar from './save_bar';

const schema = settingsSchema.pick({ kitchen: true });

interface KitchenSettingsFormProps {
  settings: Settings;
  onSaved: (settings: Settings) => void;
}

interface KitchenSettingsOptions {
  paper: BrowserPaperWidth;
  setPaper: (paper: BrowserPaperWidth) => void;
  ticket: TicketSample;
  setTicket: (ticket: TicketSample) => void;
  openedAt: string;
}

interface KitchenSettingsContentProps {
  props: FormComponentProps;
  options: KitchenSettingsOptions;
}

function useKitchenPreviewOptions() {
  const [paper, setPaper] = useState<BrowserPaperWidth>('80');
  const [ticket, setTicket] = useState<TicketSample>('new');
  const [openedAt] = useState(() => new Date().toISOString());
  return { paper, setPaper, ticket, setTicket, openedAt };
}

function KitchenSettingsContent({ props, options }: KitchenSettingsContentProps) {
  const { field } = useController({ control: props.control, name: 'kitchen.layout' });
  const layout: KitchenLayout = field.value === 'lite' ? 'lite' : 'standard';
  const order = kitchenSample(options.ticket, options.openedAt);
  const width = options.paper === '80' ? 48 : 32;
  const html = buildKitchenPrintHtml(order, width, layout);
  const [printing, setPrinting] = useState(false);
  const [mobileView, setMobileView] = useState<'edit' | 'preview'>('edit');

  const printSample = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printSampleKitchen({ html, paper: options.paper, order, layout });
    } catch {
      toast.error('Could not print the sample. Check your printer and try again.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <SectionCard
      title="Kitchen Receipt"
      hideTitleOnMobile
      hideDescriptionOnMobile
      mobileHeaderAction
      action={
        <div className="w-full @min-[43rem]/card:hidden">
          <Tabs<'edit' | 'preview'>
            name="kitchen-receipt-mobile-view"
            label="Kitchen receipt view"
            value={mobileView}
            onChange={setMobileView}
            fill
            equal
            options={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]}
          />
        </div>
      }
      description="Choose the kitchen receipt style and check how new, updated and cancelled tickets will print."
      footer={
        <>
          <Button type="button" variant="secondary" icon={Printer} disabled={printing} aria-busy={printing} onClick={printSample}>
            {printing ? 'Printing…' : 'Print sample'}
          </Button>
          <SaveBar control={props.control} loading={props.loading} error={props.error} />
        </>
      }
    >
      <div className="@container/kitchen">
        <div className="grid min-w-0 gap-6 @min-[40rem]/kitchen:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
          <div className={`min-w-0 ${mobileView === 'edit' ? 'block' : 'hidden'} @min-[40rem]/kitchen:block`}>
            <div className="flex flex-col gap-4">
              <div className="flex min-w-0 gap-2 [&_label]:px-1.5 [&_label]:text-[0.8125rem]">
                <Tabs<KitchenLayout>
                  name={field.name}
                  label="Kitchen slip style"
                  fill
                  className="grow"
                  value={layout}
                  options={[{ value: 'standard', label: 'Standard' }, { value: 'lite', label: 'Light' }]}
                  onChange={field.onChange}
                />
                <Tabs<BrowserPaperWidth>
                  name="kitchen-preview-paper"
                  label="Paper width"
                  fill
                  className="grow"
                  value={options.paper}
                  options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]}
                  onChange={options.setPaper}
                />
              </div>
              <Tabs<TicketSample>
                name="kitchen-preview-ticket"
                label="Sample ticket"
                fill
                equal
                value={options.ticket}
                options={[
                  { value: 'new', label: 'New' },
                  { value: 'updated', label: 'Updated' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
                onChange={options.setTicket}
              />
            </div>
          </div>
          <div className={`min-w-0 ${mobileView === 'preview' ? 'block' : 'hidden'} @min-[40rem]/kitchen:block`}>
            <KitchenPreview html={html} paper={options.paper} />
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

export default function KitchenSettingsForm({ settings, onSaved }: KitchenSettingsFormProps) {
  const options = useKitchenPreviewOptions();
  const defaultLayout: KitchenLayout = settings.kitchen?.layout ?? 'standard';

  return (
    <Form
      key={defaultLayout}
      schema={schema}
      defaultValues={{ kitchen: { layout: defaultLayout } }}
      noValidate
      onSubmit={({ data, onSuccess, onError, onReset }) => {
        if (data.kitchen?.layout === defaultLayout) return onReset();

        return api
          .patch('/settings', { kitchen: { layout: data.kitchen?.layout } })
          .then(res => {
            onSuccess('');
            toast.success('Settings saved');
            onSaved(res.data);
          })
          .catch(onError);
      }}
      component={props => <KitchenSettingsContent props={props} options={options} />}
    />
  );
}

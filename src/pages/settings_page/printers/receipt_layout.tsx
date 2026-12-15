import type FormComponentProps from '../../../types/form_component_props';
import Checkbox from '../../../ui/checkbox';
import Tabs from '../../../ui/tabs';
import { defaultPrintWidth } from '../../../utils/receipt_calibration';
import ReceiptMargins from './receipt_margins';

type Paper = '58' | '80';
type Props = Pick<FormComponentProps, 'control' | 'register' | 'setValue'> & {
  paper: Paper;
  onPaper?: (paper: Paper) => void;
  connected?: boolean;
  detected?: number;
};

export default function ReceiptLayout({ paper, onPaper, connected, detected, ...form }: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {onPaper && <Tabs fill equal showLabel name="paper" label="Paper width" value={paper} onChange={onPaper}
        options={[{ value: '58', label: '58 mm' }, { value: '80', label: '80 mm' }]} />}
      {connected && <p className="text-sm text-muted">Windows detects the thermal roll. This choice also sets the PDF width.</p>}
      <Checkbox label="Darker text for thermal printing" {...form.register('calibration.darkerText')} />
      <ReceiptMargins {...form} width={detected ?? defaultPrintWidth(paper === '58' ? 58 : 80)} estimated={detected === undefined} />
    </div>
  );
}

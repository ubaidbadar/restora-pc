import type FormComponentProps from '../../../types/form_component_props';
import Checkbox from '../../../ui/checkbox';
import Tabs from '../../../ui/tabs';
import { defaultPrintWidth } from '../../../utils/receipt_calibration';
import ReceiptMargins from './receipt_margins';

type Paper = '58' | '80';
type Props = Pick<FormComponentProps, 'control' | 'register' | 'setValue'> & {
  paper: Paper;
  onPaper?: (paper: Paper) => void;
  detected?: number;
};

export default function ReceiptLayout({ paper, onPaper, detected, ...form }: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {onPaper && (
        <div className="flex min-w-0 items-center justify-between gap-3">
          <span className="shrink-0 text-sm font-semibold text-ink">Paper width</span>
          <Tabs equal name="paper" label="Paper width" value={paper} onChange={onPaper}
            className="shrink-0"
            options={[{ value: '58', label: '58 mm' }, { value: '80', label: '80 mm' }]} />
        </div>
      )}
      <ReceiptMargins {...form} width={detected ?? defaultPrintWidth(paper === '58' ? 58 : 80)} />
      <Checkbox className="!items-center" label="Darker text for thermal printing" {...form.register('calibration.darkerText')} />
    </div>
  );
}

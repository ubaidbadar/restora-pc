import { RotateCcw } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import type FormComponentProps from '../../../types/form_component_props';
import Button from '../../../ui/button';
import Input from '../../../ui/input';
import { desktopMarginSchema, minimumTop, fitMargins, marginLimits, marginSchema, zeroMargins, type Margins } from '../../../utils/receipt_calibration';

type Props = Pick<FormComponentProps, 'control' | 'register' | 'setValue'> & {
  width?: number;
  allowTopTrim?: boolean;
  calibrationPath?: string;
};
const edges = Object.keys(marginLimits) as (keyof Margins)[];

export default function ReceiptMargins({ control, register, setValue, width, allowTopTrim, calibrationPath = 'calibration' }: Props) {
  const path = calibrationPath + '.margins';
  const values = useWatch({ control, name: path }) ?? zeroMargins;
  const result = (allowTopTrim ? desktopMarginSchema : marginSchema).safeParse(values);
  const margins = result.success ? result.data : zeroMargins;
  const changed = !result.success || edges.some(edge => margins[edge] !== 0);
  const fitted = width ? fitMargins(margins, width) : margins;
  const reset = () => {
    for (const edge of edges) setValue(path + '.' + edge, 0, { shouldDirty: true, shouldValidate: true });
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-heading text-ink">Print margins</span>
        <Button type="button" variant="ghost" size="sm" icon={RotateCcw} className="pe-0!" disabled={!changed} onClick={reset}>Reset margins</Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {edges.map(edge => (
          <Input key={path + '.' + edge} label={edge[0]!.toUpperCase() + edge.slice(1) + ' (mm)'}
            type="number" min={allowTopTrim && edge === 'top' ? minimumTop : 0} max={marginLimits[edge]} step={0.1} inputMode="decimal"
            defaultValue={0} error={result.error?.issues.find(issue => issue.path[0] === edge)?.message}
            {...register(path + '.' + edge, { valueAsNumber: true })} />
        ))}
      </div>
      {allowTopTrim && <p className="text-sm text-muted">Use a negative Top value down to −6 mm to remove blank space on this PC. Printer feed may still add a gap.</p>}
      {fitted !== margins && <p role="status" className="text-sm text-muted">Side margins are reduced on this roll to keep the amounts readable.</p>}
    </div>
  );
}

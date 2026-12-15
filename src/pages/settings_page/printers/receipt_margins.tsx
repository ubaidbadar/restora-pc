import { ChevronDown, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { useWatch } from 'react-hook-form';
import type FormComponentProps from '../../../types/form_component_props';
import Button from '../../../ui/button';
import Input from '../../../ui/input';
import { fitMargins, marginLimits, marginSchema, zeroMargins, type Margins } from '../../../utils/receipt_calibration';

type Props = Pick<FormComponentProps, 'control' | 'register' | 'setValue'> & { width?: number; estimated?: boolean };
const edges = Object.keys(marginLimits) as (keyof Margins)[];
const path = 'calibration.margins';

export default function ReceiptMargins({ control, register, setValue, width, estimated }: Props) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const values = useWatch({ control, name: path }) ?? zeroMargins;
  const result = marginSchema.safeParse(values);
  const margins = result.success ? result.data : zeroMargins;
  const changed = !result.success || edges.some(edge => margins[edge] > 0);
  const fitted = width ? fitMargins(margins, width) : margins;
  const remaining = width && Math.round((width - fitted.left - fitted.right) * 10) / 10;
  const reset = () => {
    for (const edge of edges) setValue(path + '.' + edge, 0, { shouldDirty: true, shouldValidate: true });
  };
  return (
    <div className="rounded-control border border-border">
      <button type="button" className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-sm hover:bg-hover"
        aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
        <span className="font-medium text-ink">Extra margins</span>
        <span className="ms-auto text-muted">{!result.success ? 'Check values' : changed ? 'Custom' : 'Automatic'}</span>
        <ChevronDown size={16} aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
      </button>
      <div id={id} hidden={!expanded}>
        <div className="flex flex-col gap-3 border-t border-border p-3">
          <p className="text-sm text-muted">Add space inside the printable area. Leave a side at 0 to keep automatic spacing.</p>
          <div className="grid grid-cols-2 gap-3">
            {edges.map(edge => (
              <Input key={edge} label={edge[0]!.toUpperCase() + edge.slice(1) + ' (mm)'}
                type="number" min={0} max={marginLimits[edge]} step={0.1} inputMode="decimal"
                defaultValue={0} error={result.error?.issues.find(issue => issue.path[0] === edge)?.message}
                {...register(path + '.' + edge, { valueAsNumber: true })} />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span aria-live="polite" className="text-sm text-muted">
              {result.success && remaining ? (estimated ? 'Approx. ' : '') + remaining + ' mm for text' : ''}
            </span>
            <Button type="button" variant="ghost" size="sm" icon={RotateCcw} disabled={!changed} onClick={reset}>Reset margins</Button>
          </div>
          {fitted !== margins && <p role="status" className="text-sm text-muted">Side margins are reduced on this roll to keep the amounts readable.</p>}
        </div>
      </div>
    </div>
  );
}

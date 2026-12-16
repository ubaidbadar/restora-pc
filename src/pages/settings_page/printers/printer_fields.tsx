import { useEffect, useState } from 'react';
import { printTarget } from '../../../utils/printer_calibration';
import Input from '../../../ui/input';
import { useWatch } from 'react-hook-form';
import PrinterPreview from './printer_preview';
import ReceiptLayout from './receipt_layout';
import type FormComponentProps from '../../../types/form_component_props';
import type MenuCategory from '../../../types/menu_category';
import Checkbox from '../../../ui/checkbox';
import PrinterCategories from './printer_categories';

export default function PrinterFields({ categories, register, control, errors, setValue, destination }: FormComponentProps & { categories: MenuCategory[]; destination?: { printer: string; scope: string } }) {
  const [target, setTarget] = useState<Awaited<ReturnType<typeof printTarget>> | null>();
  const printer = destination?.printer;
  const scope = destination?.scope;
  useEffect(() => {
    setTarget(undefined);
    if (!printer || !scope) return;
    let active = true;
    void printTarget(scope, printer).then(result => {
      if (active) setTarget(result);
    }).catch(() => { if (active) setTarget(null); });
    return () => { active = false; };
  }, [scope, printer]);
  const selected = useWatch({ control, name: 'width' });
  return (
    <>
      <Input label="Printer name" maxLength={30} error={errors.label?.message as string} {...register('label')} />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-heading text-ink">Use this printer for</legend>
        <Checkbox label="Customer receipts" value="receipt" {...register('prints')} />
        <Checkbox label="Kitchen slips" value="kitchen" {...register('prints')} />
      </fieldset>
      <PrinterCategories register={register} control={control} categories={categories} />
      <div className="border-t border-border pt-4">
        <ReceiptLayout allowTopTrim={!!destination} control={control} register={register} setValue={setValue}
          paper={Number(selected) === 32 ? '58' : '80'}
          onPaper={value => setValue('width', value === '58' ? 32 : 48, { shouldDirty: true })} detected={target?.calibration.printableMm} />
      </div>
      {printer && scope && <PrinterPreview key={printer} control={control} target={target}
        selected={Number(selected) === 32 ? 32 : 48} />}
    </>
  );
}

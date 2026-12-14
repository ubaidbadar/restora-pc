import Input from '../../../ui/input';
import Select from '../../../ui/select';
import type FormComponentProps from '../../../types/form_component_props';
import type MenuCategory from '../../../types/menu_category';
import Checkbox from '../../../ui/checkbox';
import PrinterCategories from './printer_categories';
import type { FieldErrors } from 'react-hook-form';
import type { PrinterCalibration } from '../../../utils/printer_calibration';

export default function PrinterFields({ categories, register, control, errors, nativeCalibration = false }: FormComponentProps & { categories: MenuCategory[]; nativeCalibration?: boolean }) {
  const calibrationErrors = errors.calibration as FieldErrors<PrinterCalibration> | undefined;
  return (
    <>
      <Input label="Printer name" maxLength={30} error={errors.label?.message as string} {...register('label')} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">Prints</legend>
        <Checkbox label="Customer receipts" value="receipt" {...register('prints')} />
        <Checkbox label="Kitchen slips" value="kitchen" {...register('prints')} />
      </fieldset>
      <PrinterCategories register={register} control={control} categories={categories} />
      <div className="flex flex-col gap-2">
        <Select label="Paper width" options={[{ value: '48', label: '80 mm' }, { value: '32', label: '58 mm' }]}
          {...register('width', { valueAsNumber: true })} />
        <p className="text-sm text-muted">Use the same roll in Windows printer preferences. A narrower driver setting limits the printable width.</p>
      </div>
      {nativeCalibration && <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium text-ink">Print calibration</legend>
        <p className="text-sm text-muted">Extra space in millimetres, on this printer only. Start at 0 and increase the affected edge if text is cut off.</p>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Top (mm)" type="number" min={0} max={10} step={0.5} error={calibrationErrors?.top?.message} {...register('calibration.top', { valueAsNumber: true })} />
          <Input label="Bottom (mm)" type="number" min={0} max={10} step={0.5} error={calibrationErrors?.bottom?.message} {...register('calibration.bottom', { valueAsNumber: true })} />
          <Input label="Left (mm)" type="number" min={0} max={8} step={0.5} error={calibrationErrors?.left?.message} {...register('calibration.left', { valueAsNumber: true })} />
          <Input label="Right (mm)" type="number" min={0} max={8} step={0.5} error={calibrationErrors?.right?.message} {...register('calibration.right', { valueAsNumber: true })} />
        </div>
        <Checkbox label="Darker text for thermal printing" {...register('calibration.darkerText')} />
      </fieldset>}
    </>
  );
}

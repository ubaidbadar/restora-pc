import Input from '../../../ui/input';
import Select from '../../../ui/select';
import type FormComponentProps from '../../../types/form_component_props';
import type MenuCategory from '../../../types/menu_category';
import Checkbox from '../../../ui/checkbox';
import PrinterCategories from './printer_categories';

export default function PrinterFields({ categories, register, control, errors }: FormComponentProps & { categories: MenuCategory[] }) {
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
    </>
  );
}

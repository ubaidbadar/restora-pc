import type FormComponentProps from '../../../types/form_component_props';
import type MenuCategory from '../../../types/menu_category';
import Checkbox from '../../../ui/checkbox';
import PrinterCategories from './printer_categories';

export default function PrinterFields({ categories, register, control }: FormComponentProps & { categories: MenuCategory[] }) {
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">Prints</legend>
        <Checkbox label="Customer receipts" value="receipt" {...register('prints')} />
        <Checkbox label="Kitchen slips" value="kitchen" {...register('prints')} />
      </fieldset>
      <PrinterCategories register={register} control={control} categories={categories} />
    </>
  );
}

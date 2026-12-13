import type FormComponentProps from '../../types/form_component_props';
import Input from '../../ui/input';
import fieldError from '../../utils/field_error';

export default function InvoiceFields({ register, errors }: FormComponentProps) {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div className="grid gap-4 @min-[20rem]:grid-cols-2">
        <Input label="NTN" autoComplete="off" maxLength={30} {...register('receipt.ntn')} error={fieldError(errors, 'receipt.ntn')} />
        <Input label="STRN" autoComplete="off" maxLength={30} {...register('receipt.strn')} error={fieldError(errors, 'receipt.strn')} />
      </div>
      <Input label="Closing line" dir="auto" maxLength={160} placeholder="Thank you! Please come again." {...register('receipt.footer')} error={fieldError(errors, 'receipt.footer')} />
    </div>
  );
}

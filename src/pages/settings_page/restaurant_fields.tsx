import LogoField from '../../components/logo_field';
import type FormComponentProps from '../../types/form_component_props';
import Input from '../../ui/input';
import fieldError from '../../utils/field_error';

export default function RestaurantFields({ mode = 'all', ...props }: FormComponentProps & { mode?: 'all' | 'restaurant' | 'invoice' }) {
  const { register, errors } = props;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {mode !== 'invoice' && <>
        <LogoField {...props} />
        <Input label="Restaurant name" dir="auto" required {...register('restaurantName')} error={fieldError(errors, 'restaurantName')} />
      </>}
      {mode !== 'restaurant' && <>
      <Input label="NTN" autoComplete="off" maxLength={30} {...register('receipt.ntn')} error={fieldError(errors, 'receipt.ntn')} />
      <Input label="STRN" autoComplete="off" maxLength={30} {...register('receipt.strn')} error={fieldError(errors, 'receipt.strn')} />
      <Input label="Closing line" dir="auto" maxLength={160} placeholder="Thank you! Please come again." {...register('receipt.footer')} error={fieldError(errors, 'receipt.footer')} />
      </>}
    </div>
  );
}

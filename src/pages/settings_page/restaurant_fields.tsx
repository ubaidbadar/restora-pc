import LogoField from '../../components/logo_field';
import type FormComponentProps from '../../types/form_component_props';
import Input from '../../ui/input';
import fieldError from '../../utils/field_error';

export default function RestaurantFields(props: FormComponentProps) {
  const { register, errors } = props;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <LogoField {...props} />
      <Input label="Restaurant name" dir="auto" required {...register('restaurantName')} error={fieldError(errors, 'restaurantName')} />
    </div>
  );
}

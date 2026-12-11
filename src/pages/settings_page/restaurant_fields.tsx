import LogoField from '../../components/logo_field';
import type FormComponentProps from '../../types/form_component_props';
import Input from '../../ui/input';
import Toggle from '../../ui/toggle';
import fieldError from '../../utils/field_error';

export default function RestaurantFields(props: FormComponentProps) {
  const { register, errors } = props;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <LogoField {...props} />
      <Input label="Restaurant name" dir="auto" required {...register('restaurantName')} error={fieldError(errors, 'restaurantName')} />
      <div className="grid gap-4 @min-[20rem]:grid-cols-2">
        <Input label="NTN" autoComplete="off" maxLength={30} {...register('receipt.ntn')} error={fieldError(errors, 'receipt.ntn')} />
        <Input label="STRN" autoComplete="off" maxLength={30} {...register('receipt.strn')} error={fieldError(errors, 'receipt.strn')} />
      </div>
      <Input label="Closing line" dir="auto" maxLength={160} placeholder="Thank you! Please come again." {...register('receipt.footer')} error={fieldError(errors, 'receipt.footer')} />
      <div className="flex flex-col gap-1">
        <Toggle label="Invoice verification QR" aria-describedby="receipt-qr-help" {...register('receipt.showVerificationQr')} error={fieldError(errors, 'receipt.showVerificationQr')} />
        <p id="receipt-qr-help" className="text-sm text-muted">Add a code customers can scan to verify their invoice online.</p>
      </div>
    </div>
  );
}

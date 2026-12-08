import { Eye } from 'lucide-react';
import type FormComponentProps from '../../types/form_component_props';
import Button from '../../ui/button';
import Input from '../../ui/input';
import ModalOverlay from '../../ui/modal/modal';
import Toggle from '../../ui/toggle';
import fieldError from '../../utils/field_error';
import LogoField from '../../components/logo_field';
import ReceiptPreview from './receipt_preview';

/** Logo, name and what customer receipts add. Phone, address and city are per branch (Settings → Branches), not here. */
export default function RestaurantFields(props: FormComponentProps) {
  const { register, errors, control } = props;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <LogoField {...props} />
      <div className="border-t border-border pt-6">
        <Input label="Restaurant name" dir="auto" required {...register('restaurantName')} error={fieldError(errors, 'restaurantName')} />
      </div>
      <fieldset className="flex flex-col gap-4 border-t border-border pt-6">
        <legend className="float-left mb-1 w-full">
          <span className="block font-semibold text-ink">On receipts</span>
          <span className="block text-sm text-muted">Optional. Each line is printed only when filled in. The branch's address and phone come from Settings → Branches.</span>
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="NTN" inputMode="text" autoComplete="off" {...register('receipt.ntn')} error={fieldError(errors, 'receipt.ntn')} />
          <Input label="STRN" inputMode="text" autoComplete="off" {...register('receipt.strn')} error={fieldError(errors, 'receipt.strn')} />
        </div>
        <Input label="Closing line" dir="auto" placeholder="Thank you! Please come again." {...register('receipt.footer')} error={fieldError(errors, 'receipt.footer')} />
        <div className="flex flex-col gap-1">
          <Toggle label="Invoice verification QR" aria-describedby="receipt-qr-help" {...register('receipt.showVerificationQr')} error={fieldError(errors, 'receipt.showVerificationQr')} />
          <p id="receipt-qr-help" className="text-sm text-muted">Let customers scan printed invoices to verify them online. Off by default.</p>
        </div>
        <ModalOverlay
          title="Receipt preview"
          component={({ open }) => (
            <Button type="button" variant="outline" icon={Eye} onClick={open} className="self-start">
              Preview receipt
            </Button>
          )}
        >
          <ReceiptPreview control={control} />
        </ModalOverlay>
      </fieldset>
    </div>
  );
}

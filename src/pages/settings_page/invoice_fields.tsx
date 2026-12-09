import { Eye } from 'lucide-react';
import type FormComponentProps from '../../types/form_component_props';
import Button from '../../ui/button';
import Input from '../../ui/input';
import ModalOverlay from '../../ui/modal/modal';
import Toggle from '../../ui/toggle';
import fieldError from '../../utils/field_error';
import ReceiptPreview from './receipt_preview';

export default function InvoiceFields({ register, errors, control }: FormComponentProps) {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="NTN" autoComplete="off" maxLength={30} {...register('receipt.ntn')} error={fieldError(errors, 'receipt.ntn')} />
        <Input label="STRN" autoComplete="off" maxLength={30} {...register('receipt.strn')} error={fieldError(errors, 'receipt.strn')} />
      </div>
      <Input label="Closing line" dir="auto" maxLength={160} placeholder="Thank you! Please come again." {...register('receipt.footer')} error={fieldError(errors, 'receipt.footer')} />
      <div className="flex flex-col gap-1">
        <Toggle label="Invoice verification QR" aria-describedby="receipt-qr-help" {...register('receipt.showVerificationQr')} error={fieldError(errors, 'receipt.showVerificationQr')} />
        <p id="receipt-qr-help" className="text-sm text-muted">Add a code customers can scan to verify their invoice online.</p>
      </div>
      <div className="border-t border-border pt-4">
        <ModalOverlay title="Invoice preview" component={({ open }) => (
          <Button type="button" variant="outline" icon={Eye} onClick={open}>Preview invoice</Button>
        )}>
          <ReceiptPreview control={control} />
        </ModalOverlay>
      </div>
    </div>
  );
}

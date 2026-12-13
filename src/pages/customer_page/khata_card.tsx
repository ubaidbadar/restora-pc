import type Customer from '../../types/customer';
import formatRs from '../../utils/format_rs';
import RecordPayment from './record_payment';

interface KhataCardProps {
  customer: Customer;
}

export default function KhataCard({ customer }: KhataCardProps) {
  const owes = customer.khataBalance > 0;

  return (
    // A slim bar under the numbers: loud only when the customer owes something.
    <div className={`mt-3 mb-4 flex items-center justify-between gap-3 rounded-card lg:mb-5 py-2 ps-4 pe-2 sm:ps-5 ${owes ? 'border border-warning-200 bg-warning-50' : 'bg-surface shadow-card'}`}>
      <p className="min-w-0 text-sm">
        <span className="text-muted">Khata · </span>
        {owes ? (
          <span className="font-semibold tabular-nums text-warning-800">{formatRs(customer.khataBalance)} due</span>
        ) : (
          <span className="text-body">{customer.khataBalance < 0 ? `${formatRs(-customer.khataBalance)} paid in advance` : 'Nothing due'}</span>
        )}
      </p>
      <RecordPayment customer={customer} />
    </div>
  );
}

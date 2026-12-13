import { useState } from 'react';
import PAYMENT_METHODS from '../../constants/payment_methods';
import PAYMENT_LABELS from '../../constants/payment_labels';
import type PaymentMethod from '../../types/payment_method';
import type Order from '../../types/order';
import Button from '../../ui/button';
import Input from '../../ui/input';
import Select from '../../ui/select';
import formatRs from '../../utils/format_rs';

interface Props {
  customer: boolean;
  busy: boolean;
  rates: Partial<Record<PaymentMethod, number>>;
  totalBy: (method: PaymentMethod) => number;
  save: (method: PaymentMethod, status: 'paid' | 'khata', parts: Order['payments']) => void;
}

const options = PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_LABELS[value] }));

export default function SplitPayment({ customer, busy, rates, totalBy, save }: Props) {
  const [first, setFirst] = useState<PaymentMethod>('cash');
  const [second, setSecond] = useState<PaymentMethod | 'khata'>('cash');
  const [amount, setAmount] = useState('');
  const total = totalBy(first);
  const paid = Number(amount);
  const balance = total - paid;
  const valid = Number.isSafeInteger(paid) && paid > 0 && balance > 0;
  const rate = rates[first] ?? 0;
  const methods = options.filter(option => (rates[option.value] ?? 0) === rate);
  const choices = customer && rate === (rates.cash ?? 0) ? [...methods, { value: 'khata', label: 'Add balance to Khata' }] : methods;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3" disabled={busy}>
      <Select label="First payment" options={options} value={first} onChange={event => {
        const method = event.target.value as PaymentMethod;
        setFirst(method);
        setSecond(method);
        setAmount('');
      }} />
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input label="Amount received (Rs)" inputMode="numeric" value={amount}
            onChange={event => { if (/^[0-9]*$/.test(event.target.value)) setAmount(event.target.value); }}
            error={amount && !valid ? `Enter an amount between Rs 1 and ${formatRs(total - 1)}.` : undefined} />
        </div>
        <Button variant="outline" onClick={() => setAmount(String(Math.floor(total / 2)))}>Half</Button>
      </div>
      <Select label={`Balance · ${formatRs(valid ? balance : total)}`} options={choices} value={second}
        onChange={event => setSecond(event.target.value as typeof second)} />
      <p className="text-sm text-muted">Both parts use {rate}% tax. Only matching methods are shown.{!customer ? ' A saved customer is required for Khata.' : rate !== (rates.cash ?? 0) && ' Choose Cash first to put the balance on Khata.'}</p>
      <Button disabled={!valid || busy} onClick={() => save(first, second === 'khata' ? 'khata' : 'paid', [
        { method: first, amount: paid }, { method: second, amount: balance },
      ])}>{second === 'khata' ? 'Record part payment' : `Record split · ${formatRs(total)}`}</Button>
    </fieldset>
  );
}

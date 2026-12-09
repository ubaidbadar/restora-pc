// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useForm, type FieldValues } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAuthStore from '../../store/auth_store';
import sampleMe from '../../test/sample_me';
import ReceiptPreview from './receipt_preview';

vi.mock('../../utils/offline_db', () => ({ default: { get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), clear: vi.fn(async () => undefined) } }));

function Unsaved() {
  const { control } = useForm<FieldValues>({ defaultValues: { restaurantName: 'New name', logo: '', receipt: { footer: 'See you soon' }, taxByPaymentMethod: { cash: 16, bank: 5 } } });
  return <ReceiptPreview control={control} />;
}

describe('receipt preview', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn(); // jsdom has no layout
    useAuthStore.getState().setMe(sampleMe());
  });
  afterEach(cleanup);

  it('shows what is typed with the branch of this restaurant, on either paper', () => {
    render(<Unsaved />);
    const html = () => screen.getByTitle('Receipt preview').getAttribute('srcdoc')!;
    expect(html()).toContain('New name');
    expect(html()).toContain('See you soon');
    expect(html()).toContain('Tax (16%)');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sample payment' }), { target: { value: 'bank' } });
    expect(html()).toContain('Tax (5%)');
    expect(html()).toMatch(/bank/i);
    expect(html()).toContain('Main');
    expect(html()).not.toContain('48mm / 440');
    fireEvent.click(screen.getByRole('radio', { name: '58 mm' }));
    expect(html()).toContain('48mm / 440');
  });
});

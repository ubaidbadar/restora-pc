import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import LeaveGuard from '../../components/leave_guard';
import Button from '../../ui/button';

interface SaveBarProps {
  control: Control<FieldValues>;
  loading?: boolean;
  error?: string;
}

export default function SaveBar({ control, loading, error }: SaveBarProps) {
  const { isDirty } = useFormState({ control });

  return (
    <>
      {error ? (
        <p role="alert" className="me-auto text-sm text-danger-700">{error}</p>
      ) : (
        <p role="status" className="me-auto text-sm font-medium text-warning-800">
          {isDirty && 'Unsaved changes'}
        </p>
      )}
      <Button type="submit" disabled={loading || !isDirty}>
        {loading ? 'Saving…' : 'Save changes'}
      </Button>
      <LeaveGuard when={isDirty} />
    </>
  );
}

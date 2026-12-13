import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import LeaveGuard from '../../components/leave_guard';
import Button from '../../ui/button';

interface SaveBarProps {
  control: Control<FieldValues>;
  loading?: boolean;
  error?: string;
  discard?: () => void;
}

/** Shared actions for the enclosing SectionCard footer. */
export default function SaveBar({ control, loading, error, discard }: SaveBarProps) {
  const { isDirty } = useFormState({ control });

  return (
    <>
      {error ? <p role="alert" className="me-auto text-sm text-danger-700 max-sm:basis-full">{error}</p> : isDirty && (
        <p role="status" className="me-auto text-sm font-medium text-warning-800 max-sm:basis-full">
          {discard ? 'Unsaved changes' : 'You have unsaved changes'}
        </p>
      )}
      {discard && <Button type="button" variant="ghost" disabled={loading || !isDirty} onClick={discard}>Discard</Button>}
      <Button type="submit" disabled={loading || (!!discard && !isDirty)}>
        {loading ? 'Saving…' : 'Save changes'}
      </Button>
      <LeaveGuard when={isDirty} />
    </>
  );

}

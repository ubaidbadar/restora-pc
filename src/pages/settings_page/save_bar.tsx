import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import LeaveGuard from '../../components/leave_guard';
import Button from '../../ui/button';

interface SaveBarProps {
  control: Control<FieldValues>;
  loading?: boolean;
  requireChanges?: boolean;
  placement?: 'header' | 'footer';
}

/** Saves a settings form and warns before leaving with unsaved changes. */
export default function SaveBar({ control, loading, requireChanges, placement = 'footer' }: SaveBarProps) {
  const { isDirty } = useFormState({ control });

  if (placement === 'header') {
    return <p role="status" className="text-end text-sm font-medium text-warning-800">{isDirty && 'Unsaved changes'}</p>;
  }

  return (
    <>
      {!requireChanges && (
        <p role="status" className="me-auto text-sm font-medium text-warning-800">{isDirty && 'You have unsaved changes'}</p>
      )}
      <Button type="submit" disabled={loading || (requireChanges && !isDirty)}>
        {loading ? 'Saving…' : 'Save changes'}
      </Button>
      <LeaveGuard when={isDirty} />
    </>
  );
}

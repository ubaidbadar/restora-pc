import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import LeaveGuard from '../../components/leave_guard';
import Button from '../../ui/button';

interface SaveBarProps {
  control: Control<FieldValues>;
  loading?: boolean;
  requireChanges?: boolean;
  compact?: boolean;
}

/** Saves a settings form and warns before leaving with unsaved changes. */
export default function SaveBar({ control, loading, requireChanges, compact = false }: SaveBarProps) {
  const { isDirty } = useFormState({ control });

  return (
    <>
      <p role="status" className={compact ? 'sr-only' : 'me-auto text-sm font-medium text-warning-800'}>{isDirty && 'You have unsaved changes'}</p>
      <Button type="submit" disabled={loading || (requireChanges && !isDirty)}>
        {loading ? 'Saving…' : 'Save changes'}
      </Button>
      <LeaveGuard when={isDirty} />
    </>
  );
}

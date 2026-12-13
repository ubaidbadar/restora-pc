import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import LeaveGuard from '../../components/leave_guard';
import Button from '../../ui/button';

interface SaveBarProps {
  control: Control<FieldValues>;
  loading?: boolean;
  error?: string;
  discard?: () => void;
}

/** Forms with a discard action share one sticky bar across all panels. */
export default function SaveBar({ control, loading, error, discard }: SaveBarProps) {
  const { isDirty } = useFormState({ control });

  const actions = (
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

  return discard ? (
    <footer className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mt-3 flex flex-wrap items-center justify-end gap-3 border-t border-border bg-canvas py-3 lg:bottom-0">
      {actions}
    </footer>
  ) : actions;
}

import { ChevronDown } from 'lucide-react';
import DeleteRestaurant from './delete_restaurant';
import TransferOwnership from './transfer_ownership';

/** Only for the restaurant's owner: hand it to someone else, or delete it (recoverable for 30 days). */
export default function OwnerZone() {
  return (
    <details className="group rounded-card bg-surface shadow-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 focus-visible:outline-2 focus-visible:outline-focus sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-heading text-ink">Ownership</span>
          <span className="mt-0.5 block text-sm text-muted">Manage ownership and restaurant deletion.</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-muted group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-5 border-t border-border px-5 py-5 sm:px-6">
        <p className="text-sm text-muted">Only you, as the owner of the restaurant, see this. Both actions need a sign-in from the last 10 minutes.</p>
        <TransferOwnership />
        <div className="border-t border-border pt-5">
          <DeleteRestaurant />
        </div>
      </div>
    </details>
  );
}

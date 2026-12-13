import { Users } from 'lucide-react';
import Can from '../../components/can';
import RESERVATION_STATUS_LABELS from '../../constants/reservation_status_labels';
import type Reservation from '../../types/reservation';
import type Table from '../../types/table';
import Badge from '../../ui/badge';
import formatTime from '../../utils/format_time';
import ReservationActions from './reservation_actions';

interface ReservationRowProps {
  reservation: Reservation;
  tables: Table[];
  tablesLoading: boolean;
  tablesError?: string;
  retryTables: () => void;
  onSaved: (reservation: Reservation) => void;
}

const badges = { pending: 'warning', confirmed: 'success', seated: 'neutral', cancelled: 'error' } as const;

export default function ReservationRow({ reservation, tables, tablesLoading, tablesError, retryTables, onSaved }: ReservationRowProps) {
  const name = reservation.customer?.name ?? 'Guest';
  const open = reservation.status === 'pending' || reservation.status === 'confirmed';

  return (
    <li className="@container rounded-card bg-surface p-4 shadow-card">
      <div className="grid gap-3 @min-[30rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:items-center">
        <div className="grid min-w-0 gap-1 @min-[30rem]:grid-cols-[5rem_minmax(0,1fr)] @min-[30rem]:gap-4">
          <p className="whitespace-nowrap text-sm font-medium tabular-nums text-muted @min-[30rem]:pt-1">{formatTime(reservation.dateTime)}</p>
          <div className="min-w-0">
            <p className="wrap-anywhere text-heading text-ink"><bdi>{name}</bdi></p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="inline-flex items-center gap-1 tabular-nums"><Users size={15} aria-hidden="true" />{reservation.partySize} {reservation.partySize === 1 ? 'guest' : 'guests'}</span>
              <Badge variant={badges[reservation.status]}>{RESERVATION_STATUS_LABELS[reservation.status]}</Badge>
            </p>
            {reservation.note && <p dir="auto" className="mt-1.5 wrap-anywhere text-sm text-body">{reservation.note}</p>}
          </div>
        </div>
        {open && (
          <Can permission="reservations:manage">
            <ReservationActions reservation={reservation} tables={tables} tablesLoading={tablesLoading} tablesError={tablesError} retryTables={retryTables} onSaved={onSaved} />
          </Can>
        )}
      </div>
    </li>
  );
}

import type AuditEntry from '../../../types/audit_entry';
import formatAgo from '../../../utils/format_ago';
import formatTime from '../../../utils/format_time';
import ACTION_LABELS from './action_labels';

interface ActivityRowProps {
  entry: AuditEntry;
}

/** "Hira Malik changed the access of Sana Iqbal · 5 minutes ago". */
export default function ActivityRow({ entry }: ActivityRowProps) {
  const action = entry.action.includes('.') ? entry.action : entry.action.replace('_', '.');
  const what = ACTION_LABELS[action] ?? action.replace(/[._-]+/g, ' ');
  const self = ['membership.joined', 'membership.left', 'pin.set', 'pin.removed'].includes(entry.action);
  return (
    <li className="px-5 py-3 text-sm sm:px-6">
      <p className="text-body">
        <bdi className="font-medium wrap-anywhere text-ink" title={entry.actor.email}>{entry.actor.name || entry.actor.email || (entry.actor.via === 'system' ? 'System' : 'Someone')}</bdi>
        {entry.actor.was && (
          <span className="text-muted">
            {' '}(was <bdi>{entry.actor.was}</bdi>)
          </span>
        )}{' '}
        {what}
        {!self && entry.target.label && (
          <>
            {' '}
            <bdi className="font-medium text-ink">{entry.target.label}</bdi>
          </>
        )}
      </p>
      <p className="text-xs text-muted">
        <time dateTime={entry.at}>{formatAgo(entry.at)} · {formatTime(entry.at)}</time>
        {entry.actor.via === 'pos' && ' · on a POS terminal'}
      </p>
    </li>
  );
}

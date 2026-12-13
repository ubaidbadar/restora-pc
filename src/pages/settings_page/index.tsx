import can from '@shared/can';
import { Navigate, useParams, useSearchParams } from 'react-router';
import PageHeader from '../../components/page_header';
import useBreakpoint from '../../hooks/useBreakpoint';
import useWorkplace from '../../hooks/useWorkplace';
import SettingsNav from './settings_nav';
import SETTINGS_SECTIONS from './settings_sections';

export default function SettingsPage() {
  const workplace = useWorkplace();
  const { lg } = useBreakpoint();
  const { section: picked } = useParams();
  const tab = useSearchParams()[0].get('tab');
  const sections = SETTINGS_SECTIONS.filter((section) => !section.permission || can(workplace, section.permission));
  const section = sections.find((candidate) => candidate.value === picked);

  if ((tab || picked) === 'invoices') return <Navigate to="/settings/restaurant" replace />;
  if (tab) return <Navigate to={tab === 'tables' ? '/tables' : '/settings/' + tab} replace />;
  if ((picked && !section) || (!picked && lg)) return <Navigate to={'/settings/' + sections[0]!.value} replace />;

  if (!section) {
    return (
      <>
        <PageHeader title="Settings" subtitle="Your restaurant, its branches and team, and your own account" />
        <SettingsNav sections={sections} list />
      </>
    );
  }

  return (
    <>
      <PageHeader title={lg ? 'Settings' : section.label} backTo={lg ? undefined : '/settings'} backLabel="Back to settings" />
      <div className="flex gap-6">
        {lg && <SettingsNav sections={sections} />}
        <div className="min-w-0 flex-1">{section.content}</div>
      </div>
    </>
  );
}

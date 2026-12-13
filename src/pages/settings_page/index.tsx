import can from '@shared/can';
import { Navigate } from 'react-router';
import PageHeader from '../../components/page_header';
import useWorkplace from '../../hooks/useWorkplace';
import PageTabs from '../../ui/page_tabs';
import SETTINGS_SECTIONS from './settings_sections';

interface SettingsPageProps {
  selected?: string;
}

/** Settings uses the same page tabs as Menu, with a route for each section. */
export default function SettingsPage({ selected }: SettingsPageProps) {
  const workplace = useWorkplace();
  const sections = SETTINGS_SECTIONS.filter(section =>
    (!section.permission || can(workplace, section.permission)) &&
    (!section.ownerOnly || workplace?.isPrimaryOwner),
  );
  const visible = sections.filter(section => !section.hidden);
  const section = selected ? sections.find(candidate => candidate.value === selected) : visible[0];

  if (!section) return <Navigate to="/settings" replace />;

  return (
    <>
      <PageHeader title="Settings" subtitle="Your restaurant, its branches and team, and your own account" />
      <PageTabs label="Settings" options={visible.map(({ value, label }) => ({ value, label, to: '/settings/' + value }))} value={section.value} />
      <div className="py-4">{section.content}</div>
    </>
  );
}

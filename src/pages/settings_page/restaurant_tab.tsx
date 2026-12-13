import { useSearchParams } from 'react-router';
import PageTabs from '../../ui/page_tabs';
import useWorkplace from '../../hooks/useWorkplace';
import OwnerZone from './owner/owner_zone';
import SettingsSection from './settings_section';

/** Restaurant settings use the same page tabs as Menu; owner actions stay owner-only. */
export default function RestaurantTab() {
  const [params] = useSearchParams();
  const isPrimaryOwner = useWorkplace()?.isPrimaryOwner;
  const tabs = [
    { value: 'restaurant', label: 'Restaurant', content: <SettingsSection section="restaurant" /> },
    { value: 'kitchen', label: 'Kitchen', content: <SettingsSection section="kitchen" /> },
    { value: 'invoices', label: 'Invoice', content: <SettingsSection section="invoices" /> },
    ...(isPrimaryOwner ? [{ value: 'owner', label: 'Owner', content: <OwnerZone /> }] : []),
  ];
  const tab = tabs.find(entry => entry.value === params.get('tab')) ?? tabs[0]!;

  return (
    <>
      <PageTabs label="Restaurant settings" param="tab" options={tabs} value={tab.value} />
      <div className="py-4">{tab.content}</div>
    </>
  );
}

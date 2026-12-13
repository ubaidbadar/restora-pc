import OwnerZone from './owner/owner_zone';
import SettingsSection from './settings_section';
import useWorkplace from '../../hooks/useWorkplace';

/** Restaurant details, kitchen and invoice settings, followed by owner-only actions. */
export default function RestaurantTab() {
  const isPrimaryOwner = useWorkplace()?.isPrimaryOwner;
  return (
    <div className="flex flex-col gap-6">
      <SettingsSection section="restaurant" />
      <SettingsSection section="kitchen" />
      <SettingsSection section="invoices" />
      {isPrimaryOwner && <OwnerZone />}
    </div>
  );
}

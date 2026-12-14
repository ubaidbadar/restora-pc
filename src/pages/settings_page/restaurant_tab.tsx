import useWorkplace from '../../hooks/useWorkplace';
import OwnerZone from './owner/owner_zone';
import SettingsSection from './settings_section';

/** Restaurant details and owner actions belong together on the Restaurant settings page. */
export default function RestaurantTab() {
  const isPrimaryOwner = useWorkplace()?.isPrimaryOwner;

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection section="restaurant" />
      {isPrimaryOwner && <OwnerZone />}
    </div>
  );
}

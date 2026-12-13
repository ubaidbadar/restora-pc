import type Permission from '@shared/permission';
import type { ReactNode } from 'react';
import AccountTab from './account/account_tab';
import AppearanceTab from './appearance/appearance_tab';
import ActivityCard from './activity/activity_card';
import BranchesCard from './branches/branches_card';
import DevicesTab from './devices/devices_tab';
import PrintersTab from './printers/printers_tab';
import OwnerZone from './owner/owner_zone';
import RolesCard from './roles/roles_card';
import SettingsSection from './settings_section';
import StaffTab from './staff/staff_tab';
import TeamsTab from './teams/teams_tab';
import WhatsAppTab from './whatsapp/whatsapp_tab';

interface SettingsSectionItem {
  value: string;
  label: string;
  hidden?: boolean;
  ownerOnly?: boolean;
  content: ReactNode;
  permission?: Permission;
}

/** Each settings tab, in display order, with the permission it needs. */
const SETTINGS_SECTIONS: SettingsSectionItem[] = [
  { value: 'restaurant', label: 'Restaurant', content: <SettingsSection section="restaurant" />, permission: 'settings:manage' },
  { value: 'kitchen', label: 'Kitchen', content: <SettingsSection section="kitchen" />, permission: 'settings:manage' },
  { value: 'invoices', label: 'Invoice', content: <SettingsSection section="invoices" />, permission: 'settings:manage' },
  { value: 'tax', label: 'Tax', content: <SettingsSection section="tax" />, permission: 'settings:manage' },
  { value: 'branches', label: 'Branches', content: <BranchesCard />, permission: 'branches:manage' },
  { value: 'staff', label: 'Staff', content: <StaffTab />, permission: 'staff:view' },
  { value: 'roles', label: 'Roles', content: <RolesCard />, permission: 'roles:manage' },
  { value: 'teams', label: 'Teams', content: <TeamsTab />, permission: 'teams:manage' },
  { value: 'devices', label: 'Devices', content: <DevicesTab />, permission: 'devices:manage' },
  { value: 'whatsapp', label: 'WhatsApp connection', hidden: true, content: <WhatsAppTab />, permission: 'devices:manage' },
  { value: 'printers', label: 'Printing', content: <PrintersTab />, permission: 'devices:manage' },
  { value: 'activity', label: 'Activity', content: <ActivityCard />, permission: 'audit:view' },
  { value: 'account', label: 'My account', content: <AccountTab /> },
  { value: 'appearance', label: 'Appearance', content: <AppearanceTab /> },
  { value: 'owner', label: 'Owner', content: <OwnerZone />, permission: 'settings:manage', ownerOnly: true },
];


export default SETTINGS_SECTIONS;

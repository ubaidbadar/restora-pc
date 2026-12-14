import type Permission from '@shared/permission';
import { Building2, ChefHat, FileText, History, MonitorSmartphone, Palette, Percent, Printer, MessageCircle, ShieldCheck, Store, UserCog, Users, UsersRound, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import AccountTab from './account/account_tab';
import AppearanceTab from './appearance/appearance_tab';
import ActivityCard from './activity/activity_card';
import BranchesCard from './branches/branches_card';
import DevicesTab from './devices/devices_tab';
import PrintersTab from './printers/printers_tab';
import RestaurantTab from './restaurant_tab';
import RolesCard from './roles/roles_card';
import SettingsSection from './settings_section';
import StaffTab from './staff/staff_tab';
import TeamsTab from './teams/teams_tab';
import WhatsAppTab from './whatsapp/whatsapp_tab';

interface SettingsSectionItem {
  value: string;
  label: string;
  icon: LucideIcon;
  /** The heading above it in the list. */
  group: string;
  /** Short description shown below the page title on phones. */
  mobileSubtitle?: string;
  content: ReactNode;
  permission?: Permission;
}

/** Each settings section, in list order, with the permission it needs; My account is everyone's. */
const SETTINGS_SECTIONS: SettingsSectionItem[] = [
  { value: 'restaurant', label: 'Restaurant', icon: Store, group: 'Restaurant', content: <RestaurantTab />, permission: 'settings:manage' },
  { value: 'kitchen-receipt', label: 'Kitchen Receipt', icon: ChefHat, group: 'Restaurant', mobileSubtitle: 'Choose the kitchen receipt style and check how new, updated and cancelled tickets will print.', content: <SettingsSection section="kitchen-receipt" />, permission: 'settings:manage' },
  { value: 'customer-receipt', label: 'Customer Receipt', icon: FileText, group: 'Restaurant', mobileSubtitle: 'Choose what appears on customer receipts across all branches. Restaurant name, logo and branch details are managed on the Restaurant page.', content: <SettingsSection section="customer-receipt" />, permission: 'settings:manage' },
  { value: 'tax', label: 'Tax', icon: Percent, group: 'Restaurant', content: <SettingsSection section="tax" />, permission: 'settings:manage' },
  { value: 'branches', label: 'Branches', icon: Building2, group: 'Restaurant', content: <BranchesCard />, permission: 'branches:manage' },
  { value: 'staff', label: 'Staff', icon: Users, group: 'Team', content: <StaffTab />, permission: 'staff:view' },
  { value: 'roles', label: 'Roles', icon: ShieldCheck, group: 'Team', content: <RolesCard />, permission: 'roles:manage' },
  { value: 'teams', label: 'Teams', icon: UsersRound, group: 'Team', content: <TeamsTab />, permission: 'teams:manage' },
  { value: 'devices', label: 'Devices', icon: MonitorSmartphone, group: 'Devices', content: <DevicesTab />, permission: 'devices:manage' },
  { value: 'whatsapp', label: 'WhatsApp connection', icon: MessageCircle, group: 'Devices', content: <WhatsAppTab />, permission: 'devices:manage' },
  { value: 'printers', label: 'Printing', icon: Printer, group: 'Devices', content: <PrintersTab />, permission: 'devices:manage' },
  { value: 'activity', label: 'Activity', icon: History, group: 'Records', content: <ActivityCard />, permission: 'audit:view' },
  { value: 'account', label: 'My account', icon: UserCog, group: 'You', content: <AccountTab /> },
  { value: 'appearance', label: 'Appearance', icon: Palette, group: 'You', content: <AppearanceTab /> },
];


export default SETTINGS_SECTIONS;

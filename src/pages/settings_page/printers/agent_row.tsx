import type MenuCategory from '../../../types/menu_category';
import type PrintAgent from '../../../types/print_agent';
import Badge from '../../../ui/badge';
import minutesSince from '../../../utils/minutes_since';
import BranchName from '../devices/branch_name';
import PrinterRow from './printer_row';

export default function AgentRow({ agent, categories, onSaved }: {
  agent: PrintAgent;
  categories: MenuCategory[];
  onSaved: (agent: PrintAgent) => void;
}) {
  const online = !!agent.lastSeenAt && minutesSince(agent.lastSeenAt) < 2;
  return (
    <li className="py-3">
      <div className="flex items-center gap-2 px-5 sm:px-6">
        <bdi className="font-medium text-ink">{agent.name}</bdi>
        <Badge variant={online ? 'success' : 'neutral'}>{online ? 'Online' : 'Offline'}</Badge>
        <span className="text-sm text-muted"><BranchName id={agent.branchId} /></span>
      </div>
      <ul className="mt-1 divide-y divide-border">
        {agent.printers.filter(p => p.present).map(printer => <PrinterRow key={printer.systemName} agent={agent} printer={printer} categories={categories} onSaved={onSaved} />)}
      </ul>
    </li>
  );
}

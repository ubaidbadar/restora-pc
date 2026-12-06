import { useEffect } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import SectionCard from '../../../components/section_card';
import SkeletonList from '../../../components/skeleton_list';
import useGet from '../../../hooks/useGet';
import type MenuCategory from '../../../types/menu_category';
import type PrintAgent from '../../../types/print_agent';
import Button from '../../../ui/button';
import AgentRow from './agent_row';

export default function AgentsCard({ categories }: { categories: MenuCategory[] }) {
  const { data: agents = [], loading, get, update } = useGet<PrintAgent[]>('/print-agents');
  const desktops = agents.filter(agent => agent.client === 'desktop');
  const legacy = agents.some(agent => agent.client !== 'desktop');
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) get();
    };
    const timer = window.setInterval(refresh, 5_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [get]);
  return (
    <SectionCard title="PCs and printers" description="Connect Restora PC, then choose what each printer prints. Keep the desktop open to receive web print jobs." flush
      action={<Button variant="outline" icon={RefreshCw} onClick={() => get()}>Refresh list</Button>}>
      {loading && <SkeletonList rows={2} variant="lines" />}
      {!loading && !desktops.length && (
        <div className="flex flex-col items-start gap-3 px-5 py-4 text-sm text-muted">
          <p className="font-medium text-ink">Set up printing</p>
          <p>Install Restora PC, sign in to this branch, open Settings → Printers and select Connect desktop printing.</p>
          <Button as="a" href="https://github.com/ubaidbadar/restora-pc/releases" target="_blank" rel="noreferrer" variant="outline" icon={Download}>Get Restora PC</Button>
        </div>
      )}
      {legacy && <p className="px-5 py-3 text-sm text-muted">Older PC Agent connections are no longer used for new print jobs. Connect Restora PC before removing your old setup.</p>}
      <ul className="divide-y divide-border">
        {desktops.map(agent => <AgentRow key={agent._id} agent={agent} categories={categories}
          onSaved={saved => update(current => current?.map(item => item._id === saved._id ? saved : item))}
          onRemoved={id => update(current => current?.filter(item => item._id !== id))}
          onRefresh={() => get()} />)}
      </ul>
    </SectionCard>
  );
}

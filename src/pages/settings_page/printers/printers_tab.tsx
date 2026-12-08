import { useEffect, useState, useEffectEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import Button from '../../../ui/button';
import Badge from '../../../ui/badge';
import SectionCard from '../../../components/section_card';
import FormDrawer from '../../../components/form_drawer';
import SkeletonList from '../../../components/skeleton_list';
import useGet from '../../../hooks/useGet';
import useWorkplace from '../../../hooks/useWorkplace';
import can from '@shared/can';
import type Menu from '../../../types/menu';
import type Printer from '../../../types/printer';
import { desktopPrintScope, listWindowsPrinters, loadPrinterAssignments, savePrinterAssignment, type WindowsPrinter } from '../../../utils/desktop_print_connection';
import PrinterFields from './printer_fields';
import printerSchema from './printer_schema';
import AgentsCard from './agents_card';
import toast from '../../../utils/toast';

function NativePrinters({ scope }: { scope: string }) {
  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [assignments, setAssignments] = useState<Printer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { data: menu } = useGet<Menu>('/menu');
  const categories = menu?.categories ?? [];
  const workplace = useWorkplace();
  const mayConfigure = can(workplace, 'devices:manage');

  const refresh = useEffectEvent(async (active: () => boolean) => {
    try {
      const [found, saved] = await Promise.all([listWindowsPrinters(), loadPrinterAssignments(scope)]);
      if (!active()) return;
      setPrinters(found);
      setAssignments(saved);
      setError(false);
    } catch {
      if (active()) setError(true);
    } finally {
      if (active()) setLoading(false);
    }
  });
  useEffect(() => {
    let active = true;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try { await refresh(() => active); } finally { running = false; }
    };
    void run();
    const timer = window.setInterval(() => void run(), 5000);
    window.addEventListener('focus', run);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', run); };
  }, [scope]);

  return (
    <SectionCard title="Printers" description="Choose what each Windows printer prints." flush
      action={<Button variant="outline" icon={RefreshCw} onClick={() => {
        void Promise.all([listWindowsPrinters(), loadPrinterAssignments(scope)]).then(([found, saved]) => {
          if (desktopPrintScope() !== scope) return;
          setPrinters(found); setAssignments(saved); setError(false);
        }).catch(() => setError(true));
      }}>Refresh</Button>}>
      {loading && <SkeletonList rows={2} variant="lines" />}
      {error && <p role="alert" className="px-5 py-3 text-sm text-danger-700">Could not load Windows printers. Refresh to try again.</p>}
      {!loading && !error && !printers.length && <p className="px-5 py-4 text-sm text-muted">No printers installed in Windows.</p>}
      <ul className="divide-y divide-border">
        {printers.map(printer => {
          const saved = assignments.find(p => p.systemName === printer.name);
          const names = categories.filter(c => saved?.categoryIds.includes(c._id)).map(c => c.name);
          const summary = [saved?.prints.includes('receipt') && 'Customer receipts', saved?.prints.includes('kitchen') && (names.length ? names.join(', ') : 'All kitchen categories')].filter(Boolean).join(' · ');
          return (
            <li key={printer.name} className="flex min-h-16 items-center justify-between gap-3 px-5 py-3 sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <bdi className="font-medium text-ink break-all">{printer.name}</bdi>
                  {printer.isDefault && <Badge variant="neutral">Windows default</Badge>}
                </div>
                <p className="text-sm text-muted">{summary || 'No assignment'}</p>
              </div>
              {mayConfigure && <FormDrawer title={printer.name} schema={printerSchema}
                defaultValues={{ prints: saved?.prints ?? [], categoryIds: saved?.categoryIds ?? [] }}
                onSave={async values => {
                  await savePrinterAssignment(scope, printer.name, printerSchema.parse(values));
                  if (desktopPrintScope() === scope) setAssignments(await loadPrinterAssignments(scope));
                  toast.success('Printing preferences saved');
                }}
                fields={props => <PrinterFields categories={categories} {...props} />}
                component={({ open }) => <Button size="sm" variant="outline" onClick={open}>Configure</Button>} />}
            </li>
          );
        })}
      </ul>
      {!!printers.length && <p className="px-5 py-3 text-sm text-muted">If no printer is assigned, the Windows default is used on this PC.</p>}
    </SectionCard>
  );
}

function BrowserPrinters() {
  const { data: menu } = useGet<Menu>('/menu');
  return <AgentsCard categories={menu?.categories ?? []} />;
}

export default function PrintersTab() {
  const scope = desktopPrintScope();
  return (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true
    ? <NativePrinters key={scope} scope={scope} />
    : <BrowserPrinters />;
}

import { useEffect, useState, useEffectEvent } from 'react';
import { Pencil, RefreshCw } from 'lucide-react';
import Button from '../../../ui/button';
import IconButton from '../../../ui/icon_button';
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
import { loadPrinterCalibration, savePrinterCalibration, printerCalibrationSchema } from '../../../utils/printer_calibration';

import AgentsCard from './agents_card';
import toast from '../../../utils/toast';

const nativePrinterSchema = printerSchema.extend({ calibration: printerCalibrationSchema.default(() => printerCalibrationSchema.parse({})) });

function NativePrinters({ scope }: { scope: string }) {
  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [assignments, setAssignments] = useState<Printer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshCount, setRefreshCount] = useState(0);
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
  }, [scope, refreshCount]);

  // A printer removed from Windows (or reinstalled under another name) still holds its job, and printing fails on it.
  const missing = loading || error ? [] : assignments.filter(p => p.prints.length && !printers.some(found => found.name === p.systemName));
  // What no printer was chosen for goes to the Windows default.
  const unassigned = (kind: 'receipt' | 'kitchen') => !assignments.some(p => p.prints.includes(kind));

  return (
    <SectionCard title="Printers" description="Choose what each Windows printer prints." flush
      action={<Button variant="outline" icon={RefreshCw} disabled={loading} onClick={() => {
        setLoading(true);
        setError(false);
        setRefreshCount(count => count + 1);
      }}>Refresh</Button>}>
      {loading && <SkeletonList rows={2} variant="lines" />}
      {error && <p role="alert" className="px-5 py-3 text-sm text-danger-700">Could not load Windows printers. Refresh to try again.</p>}
      {!loading && !error && !printers.length && <p className="px-5 py-4 text-sm text-muted">No printers found. Install a printer in Windows, then refresh this list.</p>}
      <ul className="divide-y divide-border">
        {!loading && !error && printers.map(printer => {
          const saved = assignments.find(p => p.systemName === printer.name);
          const names = categories.filter(c => saved?.categoryIds.includes(c._id)).map(c => c.name);
          const summary = [
            saved && 'Automatic roll sizing',
            saved && saved.label !== printer.name && printer.name,
            saved?.prints.includes('receipt') && 'Customer receipts',
            saved?.prints.includes('kitchen') && (saved.categoryIds.length ? names.join(', ') || 'Selected kitchen categories' : 'All kitchen categories'),
            printer.isDefault && unassigned('receipt') && 'Customer receipts (as default)',
            printer.isDefault && unassigned('kitchen') && 'Kitchen slips (as default)',
          ].filter(Boolean).join(' · ');
          return (
            <li key={printer.name} className="flex min-h-16 items-center justify-between gap-3 px-5 py-3 sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <bdi className="font-medium text-ink break-all">{saved?.label || printer.name}</bdi>
                  {printer.isDefault && <Badge variant="neutral">Windows default</Badge>}
                </div>
                <p className="text-sm text-muted">{summary || 'Prints nothing'}</p>
              </div>
              {mayConfigure && <FormDrawer title={printer.name} schema={nativePrinterSchema}
                defaultValues={{ calibration: saved?.calibration ?? loadPrinterCalibration(scope, printer.name), label: saved?.label ?? printer.name.slice(0, 30), width: saved?.width ?? 48, prints: saved?.prints ?? [], categoryIds: saved?.categoryIds ?? [] }}
                onSave={async values => {
                  const { calibration, ...assignment } = nativePrinterSchema.parse(values);
                  await savePrinterAssignment(scope, printer.name, { ...assignment, calibration });
                  if (desktopPrintScope() !== scope) return;
                  savePrinterCalibration(scope, printer.name, calibration);
                  if (desktopPrintScope() === scope) setAssignments(await loadPrinterAssignments(scope));
                  toast.success('Printing preferences saved');
                }}
                fields={props => <PrinterFields categories={categories} destination={{ printer: printer.name, scope }} {...props} />}
                component={({ open }) => <IconButton icon={Pencil} aria-label={`Edit ${printer.name}`} onClick={open} />} />}
            </li>
          );
        })}
        {missing.map(printer => (
          <li key={printer.systemName} className="flex min-h-16 items-center justify-between gap-3 px-5 py-3 sm:px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <bdi className="font-medium text-ink break-all">{printer.systemName}</bdi>
                <Badge variant="warning">Not in Windows</Badge>
              </div>
              <p className="text-sm text-muted">Printing to it fails. Remove it, then choose another printer.</p>
            </div>
            {mayConfigure && <Button size="sm" variant="outline" onClick={() => {
              void savePrinterAssignment(scope, printer.systemName, { prints: [], categoryIds: [] })
                .then(async () => {
                  if (desktopPrintScope() === scope) setAssignments(await loadPrinterAssignments(scope));
                })
                .catch((err: Error) => toast.error(err.message));
            }}>Remove</Button>}
          </li>
        ))}
      </ul>
      {!loading && !error && !!printers.length && <p className="border-t border-border px-5 py-3 text-sm text-muted sm:px-6">{printers.some(p => p.isDefault) ? 'Unassigned receipts and kitchen slips go to the Windows default on this PC.' : 'Windows has no default printer. Assign each job here or choose a default in Windows.'}</p>}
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

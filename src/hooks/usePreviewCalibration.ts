import { createContext, useContext, useEffect, useState } from 'react';
import type { BrowserPaperWidth } from '../utils/browser_paper_width';
import { desktopPrintScope, listWindowsPrinters, loadPrinterAssignments } from '../utils/desktop_print_connection';
import { printTarget, printerCalibrationSchema, type PrintProfile } from '../utils/printer_calibration';
import { loadBrowserCalibration } from '../utils/receipt_calibration';

export const PrinterPreviewContext = createContext<PrintProfile | undefined>(undefined);

const defaults = printerCalibrationSchema.parse({});

export default function usePreviewCalibration({ paper, kind }: { paper: BrowserPaperWidth; kind: 'receipt' | 'kitchen' }) {
  const desktop = (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true;
  const draft = useContext(PrinterPreviewContext);
  const scope = desktop && !draft ? desktopPrintScope() : '';
  const key = JSON.stringify([scope, paper, kind]);
  const [saved, setSaved] = useState<{ key: string; profile: PrintProfile }>();

  useEffect(() => {
    if (!scope) return;
    let active = true;
    async function load() {
      const width = paper === '58' ? 32 : 48;
      const inventory = await loadPrinterAssignments(scope);
      const assignments = inventory.filter(p => p.prints.includes(kind));
      // One preview can represent one destination. Prefer a matching roll.
      const printer = (assignments.find(p => p.width === width) ?? assignments[0])?.systemName
        ?? (await listWindowsPrinters()).find(p => p.isDefault)?.name;
      if (!printer || !active) return;
      const target = await printTarget(scope, printer, width, inventory.find(p => p.systemName === printer)?.calibration);
      const profile = target.width === width ? target.calibration : defaults;
      if (active) setSaved({ key, profile });
    }
    void load().catch(() => { /* Retain a roll preview when Windows is unavailable. */ });
    return () => { active = false; };
  }, [scope, paper, kind, key]);

  if (draft) return draft;
  if (!desktop) return loadBrowserCalibration(paper);
  return saved?.key === key ? saved.profile : defaults;
}

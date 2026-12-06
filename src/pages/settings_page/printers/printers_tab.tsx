import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Button from '../../../ui/button';
import Select from '../../../ui/select';
import { getPrinterModes, setPrinterMode } from '../../../utils/printer_mode';
import toast from '../../../utils/toast';
import { connectDesktopPrinting, desktopPrintScope, loadDesktopConnection } from '../../../utils/desktop_print_connection';
import type { DesktopConnection } from '../../../utils/desktop_print_connection';
import useWorkplace from '../../../hooks/useWorkplace';
import can from '@shared/can';
import useGet from '../../../hooks/useGet';
import type Menu from '../../../types/menu';
import SectionCard from '../../../components/section_card';
import AgentsCard from './agents_card';

interface NativePrinter {
  name: string;
  isDefault: boolean;
}

function NativePrinters() {
  const [printers, setPrinters] = useState<NativePrinter[]>([]);
  const [error, setError] = useState<string>();
  const [modes, setModes] = useState(getPrinterModes);
  const [connection, setConnection] = useState<DesktopConnection>();
  const [connecting, setConnecting] = useState(false);
  const mayConnect = can(useWorkplace(), 'devices:manage');
  useEffect(() => {
    let active = true;
    const refresh = () => void loadDesktopConnection(desktopPrintScope()).then(value => { if (active) setConnection(value); });
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    let left = false;
    let running = false;
    const refresh = async () => {
      if (running || left) return;
      running = true;
      try {
        const found = await invoke<NativePrinter[]>('native_printers');
        if (!left) setPrinters(found);
      } catch (reason) {
        if (!left) setError(String(reason));
      } finally { running = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => { left = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  const defaultPrinter = printers.find((printer) => printer.isDefault);
  return (
    <div className="flex flex-col gap-4">
    <SectionCard title="Windows printing" description="Built directly into Restora POS. No separate agent or local server.">
      <div className="flex flex-col gap-3 px-5 py-4 text-sm text-body sm:px-7">
        <p>Kitchen slips and receipts print directly to Windows. Connect this desktop to receive print jobs from the website and other devices.</p>
        {connection ? <p role="status">Connected to this branch for web printing. Keep Restora PC open and configure printer destinations below.</p> :
          mayConnect && <Button disabled={connecting || !printers.length} onClick={() => {
            setConnecting(true);
            setError(undefined);
            void connectDesktopPrinting('Restora PC').then(setConnection, reason => setError(String(reason))).finally(() => setConnecting(false));
          }}>{connecting ? 'Connecting…' : 'Connect desktop printing'}</Button>}
        {error ? <p role="alert" className="text-danger-700">{error}</p> :
          defaultPrinter ? <p role="status">Default printer: <strong>{defaultPrinter.name}</strong></p> :
            <p role="status">No Windows default printer detected. Install your printer and set it as default in Windows Settings.</p>}
        {printers.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-muted">Select Windows driver for ordinary or virtual printers. Use RAW ESC/POS only for compatible thermal printers. Settings are saved on this PC.</p>
            {printers.map(printer => (
              <Select
                key={printer.name}
                label={printer.name + (printer.isDefault ? ' (default)' : '')}
                aria-label={'Printing method for ' + printer.name}
                value={modes[printer.name] ?? 'driver'}
                options={[
                  { value: 'driver', label: 'Windows driver (recommended)' },
                  { value: 'raw', label: 'RAW ESC/POS (thermal)' },
                ]}
                onChange={event => {
                  try {
                    setPrinterMode(printer.name, event.target.value === 'raw' ? 'raw' : 'driver');
                    setModes(getPrinterModes());
                  } catch {
                    toast.error('Could not save the printer settings on this PC.');
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
    </SectionCard>
    {connection && mayConnect && <BrowserPrinters />}
    </div>
  );
}

function BrowserPrinters() {
  const { data: menu } = useGet<Menu>('/menu');
  return <AgentsCard categories={menu?.categories ?? []} />;
}

export default function PrintersTab() {
  return (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true
    ? <NativePrinters />
    : <BrowserPrinters />;
}

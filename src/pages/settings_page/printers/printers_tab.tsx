import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Button from '../../../ui/button';
import Select from '../../../ui/select';
import { getPrinterModes, setPrinterMode, getLocalPrinter, setLocalPrinter, getLocalPrintOptions, setLocalPrintOptions } from '../../../utils/printer_mode';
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
  const [inventoryError, setInventoryError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const [modes, setModes] = useState(getPrinterModes);
  const [localReceipt, setLocalReceipt] = useState(() => getLocalPrinter('receipt') ?? '');
  const [localKitchen, setLocalKitchen] = useState(() => getLocalPrinter('kitchen') ?? '');
  const [testing, setTesting] = useState<string>();
  const [receiptOptions, setReceiptOptions] = useState(() => getLocalPrintOptions('receipt'));
  const [kitchenOptions, setKitchenOptions] = useState(() => getLocalPrintOptions('kitchen'));
  const workplace = useWorkplace();
  const branchId = workplace?.branch?._id;
  const testPrinter = async (printer: NativePrinter) => {
    if (!branchId || testing) return;
    setTesting(printer.name);
    try {
      await invoke('native_print', {
        request: {
          branchId,
          orderKey: 'test-' + crypto.randomUUID(),
          printer: printer.name,
          printerModes: getPrinterModes(),
          kind: 'receipt',
          width: connection?.printers.find(p => p.systemName === printer.name)?.width ?? (printer.name === localKitchen && printer.name !== localReceipt ? kitchenOptions.width : receiptOptions.width),
          copies: 1,
          order: {
            dailyToken: 'TEST',
            type: 'takeaway',
            createdAt: new Date().toISOString(),
            items: [{ name: 'Restora printer test', qty: 1, price: 0 }],
            total: 0,
          },
          header: { restaurant: 'TEST PRINT', footer: 'No sale was created.' },
        },
      });
      toast.info('Test receipt submitted. Check your printer output.');
    } catch (reason) {
      toast.error('Test print failed: ' + String(reason));
    } finally {
      setTesting(undefined);
    }
  };
  const [connection, setConnection] = useState<DesktopConnection>();
  const [connecting, setConnecting] = useState(false);
  const mayConnect = can(workplace, 'devices:manage');
  const scope = desktopPrintScope();
  useEffect(() => {
    let active = true;
    setConnection(undefined);
    const refresh = () => void loadDesktopConnection(scope).then(value => { if (active) setConnection(value); }).catch(() => { if (active) setError('Could not load saved desktop connection.'); });
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [scope]);
  const refresh = useCallback(async () => {
    if (inFlight.current || !mounted.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      const found = await invoke<NativePrinter[]>('native_printers');
      if (mounted.current) {
        setPrinters(found);
        setInventoryError(undefined);
        setLoaded(true);
      }
    } catch (reason) {
      if (mounted.current) setInventoryError(String(reason));
    } finally {
      inFlight.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    const focus = () => { void refresh(); };
    window.addEventListener('focus', focus);
    return () => { mounted.current = false; window.clearInterval(timer); window.removeEventListener('focus', focus); };
  }, [refresh]);
  const defaultPrinter = printers.find((printer) => printer.isDefault);
  const localOptions = (name: string) => [
    { value: '', label: 'Windows default printer' },
    ...(name && !printers.some(printer => printer.name === name) ? [{ value: name, label: name + ' (not installed)' }] : []),
    ...printers.map(printer => ({ value: printer.name, label: printer.name })),
  ];
  const changeLocal = (kind: 'receipt' | 'kitchen', name: string) => {
    try {
      setLocalPrinter(kind, name);
      if (kind === 'receipt') setLocalReceipt(name);
      else setLocalKitchen(name);
    } catch {
      toast.error('Could not save the printer settings on this PC.');
    }
  };
  const renderOptions = (kind: 'receipt' | 'kitchen') => {
    const options = kind === 'receipt' ? receiptOptions : kitchenOptions;
    const update = (next: typeof options) => {
      try {
        setLocalPrintOptions(kind, next);
        if (kind === 'receipt') setReceiptOptions(next);
        else setKitchenOptions(next);
      } catch {
        toast.error('Could not save the printer settings on this PC.');
      }
    };
    return (
      <div className="grid grid-cols-2 gap-3">
        <Select label="Paper width" aria-label={kind + ' paper width'} value={String(options.width)} options={[{ value: '32', label: '58 mm' }, { value: '48', label: '80 mm' }]} onChange={event => update({ ...options, width: event.target.value === '32' ? 32 : 48 })} />
        <Select label="Copies" aria-label={kind + ' copies'} value={String(options.copies)} options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))} onChange={event => update({ ...options, copies: Number(event.target.value) })} />
      </div>
    );
  };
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
        {error && <p role="alert" className="text-danger-700">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status">{!loaded ? 'Detecting Windows printers…' : `${printers.length} installed printer${printers.length === 1 ? '' : 's'}`}</p>
          <Button size="sm" disabled={refreshing} onClick={() => void refresh()}>Refresh printers</Button>
        </div>
        {inventoryError && <p role="alert" className="text-danger-700">Could not refresh printers. {loaded ? 'Showing the last known list. ' : ''}{inventoryError}</p>}
        {loaded && (defaultPrinter ? <p>Windows default: <strong>{defaultPrinter.name}</strong></p> : <p>No Windows default printer. Choose a printer below.</p>)}
        {loaded && !printers.length && <p>Install a printer in Windows Settings, then refresh this list.</p>}
        {(printers.length > 0 || localReceipt || localKitchen) && (
          <div className="flex flex-col gap-3">
            <p className="text-muted">Select Windows driver for ordinary or virtual printers. Use RAW ESC/POS only for compatible thermal printers. Settings are saved on this PC. Installed does not mean connected or ready; use Test print to check output.</p>
            {!connection && (
              <>
                <Select label="Receipt printer" aria-label="Receipt printer" value={localReceipt} options={localOptions(localReceipt)} onChange={event => changeLocal('receipt', event.target.value)} />
                {renderOptions('receipt')}
                <Select label="Kitchen printer" aria-label="Kitchen printer" value={localKitchen} options={localOptions(localKitchen)} onChange={event => changeLocal('kitchen', event.target.value)} />
                {renderOptions('kitchen')}
              </>
            )}
            {printers.map(printer => (
              <div key={printer.name} className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-48">
              <Select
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
              </div>
              <Button size="sm" disabled={!!testing || !branchId} onClick={() => void testPrinter(printer)}>{testing === printer.name ? 'Submitting…' : 'Test print'}</Button>
              </div>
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

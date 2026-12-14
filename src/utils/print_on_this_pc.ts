import printerWidth from './printer_width';
import { printCalibration } from './printer_calibration';
import getCache from '../store/get_cache';
import useAuthStore from '../store/auth_store';
import type Menu from '../types/menu';
import type Order from '../types/order';
import type Printer from '../types/printer';
import type { KitchenLayout } from '@shared/restaurant_settings';
import { desktopPrintScope, loadPrinterAssignments, listWindowsPrinters } from './desktop_print_connection';
import { invoke } from '@tauri-apps/api/core';
import receiptLogo from './receipt_logo';
import { prepareKitchenDocument, prepareReceiptDocument } from './receipt_document';
import type { ReceiptHeader } from './print_order';

/**
 * Prints directly through this app's native Windows spooler bridge, without a localhost service.
 * Printer assignments and kitchen categories are read from this desktop app's saved settings.
 *
 * The native bridge deduplicates a slip by key, kind and printer. Without a `key`, a manual reprint gets a fresh key.
 * With a `key`, automatic offline and synced slips share the same key so the kitchen receives them once.
 */
export default async function printOnThisPc(order: Order, kind: 'kitchen' | 'receipt', key?: string, reportError?: (message: string) => void, options?: { width?: 32 | 48; header?: ReceiptHeader; kitchenLayout?: KitchenLayout; ignoreKitchenCategories?: boolean }): Promise<boolean> {
  if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true) {
    const scope = desktopPrintScope();
    const workplace = useAuthStore.getState().me?.workplace;
    const branchId = workplace?.branch?._id;
    if (!branchId || (order.branchId && order.branchId !== branchId)) {
      reportError?.('Select the order’s restaurant branch first.');
      return false;
    }
    const branch = workplace?.branch;
    const receipt = workplace?.settings.receipt;
    const header = {
      restaurant: workplace?.restaurant.name ?? '',
      logo: workplace?.restaurant.logo,
      branch: branch ? [branch.name, [branch.address, branch.area, branch.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : undefined,
      phone: branch?.phone,
      ntn: receipt?.ntn,
      strn: receipt?.strn,
      footer: receipt?.footer,
      showVerificationQr: receipt?.showVerificationQr === true,
      ...options?.header,
    };
    const logoData = kind === 'receipt' ? await receiptLogo(header.logo, workplace?.restaurant._id ?? '').catch(() => undefined) : undefined;
    const inventory = await Promise.all([loadPrinterAssignments(scope), listWindowsPrinters()]).catch(error => {
      reportError?.(error instanceof Error ? error.message : String(error));
      return null;
    });
    if (!inventory) return false;
    const [assignments, printers] = inventory;
    if (desktopPrintScope() !== scope) return false;
    const selected = assignments.filter(p => p.prints.includes(kind));
    const menu = getCache.get(getCache.keyOf('/menu')) as Menu | undefined;
    const fallback = printers.find(p => p.isDefault);
    const destinations: (Printer | undefined)[] = selected.length ? selected : fallback ? [undefined] : [];
    if (!destinations.length) {
      const job = kind === 'kitchen' ? 'kitchen slips' : 'customer receipts';
      reportError?.(`Choose a printer for ${job} in Settings → Printing, or set a default printer in Windows.`);
      return false;
    }
    const orderKey = key ?? `${order._id}~manual-${crypto.randomUUID()}`;
    const submitted: string[] = [];
    const failures: string[] = [];
    let skippedUnchanged = false;
    for (const printer of destinations) {
      const items = kind === 'kitchen' && printer?.categoryIds.length && !options?.ignoreKitchenCategories
        ? order.items.filter(item => printer.categoryIds.includes(menu?.items.find(dish => dish._id === item.itemId)?.categoryId ?? ''))
        : order.items;
      if (desktopPrintScope() !== scope) return false;
      if (!items.length) continue;
      // An update ticket carries unchanged dishes for context, but never print to a station with no changed dish.
      if (kind === 'kitchen' && items.every(item => item.name.startsWith('ALREADY SENT '))) { skippedUnchanged = true; continue; }
      const name = printer?.systemName ?? fallback?.name;
      try {
        if (!name || !printers.some(p => p.name === name)) {
          failures.push(`Windows cannot find “${name}”. Choose another printer in Settings → Printing.`);
          continue;
        }
        const width = await printerWidth(name, options?.width ?? printer?.width);
        const calibration = await printCalibration(scope, name, width);
        const printableOrder = { ...order, items };
        const kitchenLayout = options?.kitchenLayout ?? workplace?.settings.kitchen?.layout ?? 'standard';
        const receiptDocument = kind === 'receipt'
          ? await prepareReceiptDocument(order, width, header, logoData, calibration)
          : await prepareKitchenDocument(printableOrder, width, kitchenLayout, calibration);
        if (desktopPrintScope() !== scope) return false;
        await invoke('native_print', {
        request: {
          branchId,
          orderKey,
          kind,
          order: printableOrder,
          printer: name,
          header,
          receiptDocument,
          width,
          copies: 1,
        },
      });
        submitted.push(name);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (failures.length) {
      const partial = submitted.length ? `Already submitted to ${submitted.join(', ')}. Retrying may print another copy. ` : '';
      reportError?.(partial + failures.join(' '));
      return false;
    }
    if (!submitted.length && kind === 'kitchen' && !skippedUnchanged) {
      reportError?.('No items matched the kitchen categories assigned in Settings → Printing.');
    }
    return submitted.length > 0;
  }

  return false; // Browser printing is handled by print_order.ts.
}

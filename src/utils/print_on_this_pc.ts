import printerWidth from './printer_width';
import getCache from '../store/get_cache';
import useAuthStore from '../store/auth_store';
import type Menu from '../types/menu';
import type Order from '../types/order';
import type Printer from '../types/printer';
import { desktopPrintScope, loadPrinterAssignments, listWindowsPrinters } from './desktop_print_connection';
import { invoke } from '@tauri-apps/api/core';
import receiptLogo from './receipt_logo';
import { renderReceiptPng } from './receipt_raster';
import type { ReceiptHeader } from './print_order';

/**
 * Prints an order's slip on this PC's printers through the print agent, which works without internet: the printers come
 * from the agent, the dishes' categories from the saved menu. True when a printer took it.
 *
 * The agent prints a slip once per key, kind and printer. With no `key` a person asked for it: the key is the order's
 * id, and a slip printed before is printed again with a key of its own. With a `key` it is an automatic slip, such as
 * an offline order's kitchen slip keyed by its clientId: the synced order's slip from the server has the same key, so
 * the kitchen gets it once. Printed before counts as printed.
 */
export default async function printOnThisPc(order: Order, kind: 'kitchen' | 'receipt', key?: string, reportError?: (message: string) => void, options?: { width?: 32 | 48; header?: ReceiptHeader }): Promise<boolean> {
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
    for (const printer of destinations) {
      const items = kind === 'kitchen' && printer?.categoryIds.length
        ? order.items.filter(item => printer.categoryIds.includes(menu?.items.find(dish => dish._id === item.itemId)?.categoryId ?? ''))
        : order.items;
      if (desktopPrintScope() !== scope) return false;
      if (!items.length) continue;
      const name = printer?.systemName ?? fallback?.name;
      try {
        if (!name || !printers.some(p => p.name === name)) {
          failures.push(`Windows cannot find “${name}”. Choose another printer in Settings → Printing.`);
          continue;
        }
        const width = await printerWidth(name, options?.width ?? printer?.width);
        const receiptPng = kind === 'receipt' ? await renderReceiptPng(order, width, header, logoData) : undefined;
        if (desktopPrintScope() !== scope) return false;
        await invoke('native_print', {
        request: {
          branchId,
          orderKey,
          kind,
          order: { ...order, items },
          printer: name,
          header,
          receiptPng,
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
    if (!submitted.length && kind === 'kitchen') {
      reportError?.('No items matched the kitchen categories assigned in Settings → Printing.');
    }
    return submitted.length > 0;
  }

  return false; // A browser never contacts a legacy agent.
}

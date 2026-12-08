import getCache from '../store/get_cache';
import useAuthStore from '../store/auth_store';
import type Menu from '../types/menu';
import type Order from '../types/order';
import type Printer from '../types/printer';
import { desktopPrintScope, loadPrinterAssignments, listWindowsPrinters } from './desktop_print_connection';
import { invoke } from '@tauri-apps/api/core';
import receiptLogo from './receipt_logo';
import { renderReceiptPng } from './receipt_raster';

/**
 * Prints an order's slip on this PC's printers through the print agent, which works without internet: the printers come
 * from the agent, the dishes' categories from the saved menu. True when a printer took it.
 *
 * The agent prints a slip once per key, kind and printer. With no `key` a person asked for it: the key is the order's
 * id, and a slip printed before is printed again with a key of its own. With a `key` it is an automatic slip, such as
 * an offline order's kitchen slip keyed by its clientId: the synced order's slip from the server has the same key, so
 * the kitchen gets it once. Printed before counts as printed.
 */
export default async function printOnThisPc(order: Order, kind: 'kitchen' | 'receipt', key?: string, reportError?: (message: string) => void): Promise<boolean> {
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
      branch: branch ? [branch.name, branch.address, branch.area, branch.city].filter(Boolean).join(', ') : undefined,
      phone: branch?.phone,
      ntn: receipt?.ntn,
      strn: receipt?.strn,
      footer: receipt?.footer,
      showVerificationQr: receipt?.showVerificationQr === true,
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
      reportError?.('Assign a receipt printer in Restora or select a Windows default printer.');
      return false;
    }
    const orderKey = key ?? `${order._id}~manual-${crypto.randomUUID()}`;
    let sent = false;
    let failed = false;
    for (const printer of destinations) {
      const items = kind === 'kitchen' && printer?.categoryIds.length
        ? order.items.filter(item => printer.categoryIds.includes(menu?.items.find(dish => dish._id === item.itemId)?.categoryId ?? ''))
        : order.items;
      if (desktopPrintScope() !== scope) return false;
      if (!items.length) continue;
      try {
        const name = printer?.systemName ?? fallback?.name;
        if (!name || !printers.some(p => p.name === name)) {
          reportError?.('The selected Windows printer is no longer installed. Check printer settings.');
          failed = true;
          continue;
        }
        const width = await invoke<32 | 48>('native_printer_width', { printer: name });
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
        sent = true;
      } catch (error) {
        reportError?.(error instanceof Error ? error.message : String(error));
        failed = true;
      }
    }
    return sent && !failed;
  }

  return false; // A browser never contacts a legacy agent.
}

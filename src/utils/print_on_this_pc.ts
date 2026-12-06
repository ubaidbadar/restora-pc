import getCache from '../store/get_cache';
import useAuthStore from '../store/auth_store';
import type Menu from '../types/menu';
import type Order from '../types/order';
import type Printer from '../types/printer';
import { desktopPrintScope, loadDesktopConnection } from './desktop_print_connection';
import { invoke } from '@tauri-apps/api/core';
import { getPrinterModes, getLocalPrinter, getLocalPrintOptions } from './printer_mode';

/**
 * Prints an order's slip on this PC's printers through the print agent, which works without internet: the printers come
 * from the agent, the dishes' categories from the saved menu. True when a printer took it.
 *
 * The agent prints a slip once per key, kind and printer. With no `key` a person asked for it: the key is the order's
 * id, and a slip printed before is printed again with a key of its own. With a `key` it is an automatic slip, such as
 * an offline order's kitchen slip keyed by its clientId: the synced order's slip from the server has the same key, so
 * the kitchen gets it once. Printed before counts as printed.
 */
export default async function printOnThisPc(order: Order, kind: 'kitchen' | 'receipt', key?: string): Promise<boolean> {
  if ((window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true) {
    const scope = desktopPrintScope();
    const workplace = useAuthStore.getState().me?.workplace;
    const branchId = workplace?.branch?._id;
    if (!branchId || (order.branchId && order.branchId !== branchId)) return false;
    const branch = workplace?.branch;
    const receipt = workplace?.settings.receipt;
    const header = {
      restaurant: workplace?.restaurant.name ?? '',
      branch: branch ? [branch.name, branch.address, branch.area, branch.city].filter(Boolean).join(', ') : undefined,
      phone: branch?.phone,
      ntn: receipt?.ntn,
      strn: receipt?.strn,
      footer: receipt?.footer,
    };
    const logo = workplace?.restaurant.logo;
    let logoData: number[] | undefined;
    if (kind === 'receipt' && logo?.startsWith('https://')) {
      try {
        const response = await fetch(logo, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(3000) });
        if (response.ok) {
          const data = await response.blob();
          if (data.size <= 2 * 1024 * 1024) logoData = Array.from(new Uint8Array(await data.arrayBuffer()));
        }
      } catch {
        // A missing image never blocks an offline receipt.
      }
    }
    const connection = await loadDesktopConnection(scope).catch(() => null);
    if (connection === null) return false;
    if (desktopPrintScope() !== scope) return false;
    const selected = connection?.printers.filter(p => p.present && p.prints.includes(kind));
    const menu = getCache.get(getCache.keyOf('/menu')) as Menu | undefined;
    const destinations: (Printer | undefined)[] = connection ? selected ?? [] : [undefined];
    const localOptions = getLocalPrintOptions(kind);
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
        await invoke('native_print', {
        request: {
          branchId,
          orderKey,
          kind,
          order: { ...order, items },
          printer: printer?.systemName ?? getLocalPrinter(kind),
          printerModes: getPrinterModes(),
          header,
          logoData,
          width: printer?.width ?? localOptions.width,
          copies: printer?.copies ?? localOptions.copies,
        },
      });
        sent = true;
      } catch {
        failed = true;
      }
    }
    return sent && !failed;
  }

  return false; // A browser never contacts a legacy agent.
}

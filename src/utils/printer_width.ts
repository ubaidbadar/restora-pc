import { invoke } from '@tauri-apps/api/core';

/** Use the narrower of the selected roll and Windows driver paper. */
export default function printerWidth(printer: string, selected?: 32 | 48) {
  return selected === 32 ? Promise.resolve(32 as const) : invoke<32 | 48>('native_printer_width', { printer });
}

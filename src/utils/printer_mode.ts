export type PrinterMode = 'driver' | 'raw';

const key = 'restora:windows-printer-modes';

export function getPrinterModes(): Record<string, PrinterMode> {
  const modes: Record<string, PrinterMode> = Object.create(null);
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      for (const [name, mode] of Object.entries(saved)) {
        if (mode === 'driver' || mode === 'raw') modes[name] = mode;
      }
    }
  } catch {
    // Default to the Windows driver if the stored preferences cannot be read.
  }
  return modes;
}

export function setPrinterMode(name: string, mode: PrinterMode) {
  const modes = getPrinterModes();
  modes[name] = mode;
  localStorage.setItem(key, JSON.stringify(modes));
}

const destinationKey = (kind: 'receipt' | 'kitchen') => 'restora:windows-local-printer:' + kind;

export function getLocalPrinter(kind: 'receipt' | 'kitchen'): string | undefined {
  try {
    return localStorage.getItem(destinationKey(kind)) || undefined;
  } catch {
    return undefined;
  }
}

export function setLocalPrinter(kind: 'receipt' | 'kitchen', name: string) {
  if (name) localStorage.setItem(destinationKey(kind), name);
  else localStorage.removeItem(destinationKey(kind));
}

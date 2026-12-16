import { invoke } from '@tauri-apps/api/core';
import { defaultPrintWidth, loadPrinterCalibration, type PrinterCalibration } from './receipt_calibration';
export { calibratedReceiptHtml, loadPrinterCalibration, savePrinterCalibration, printerCalibrationSchema, type PrinterCalibration } from './receipt_calibration';

type PrinterGeometry = { paperWidthMm: number; printableWidthMm: number; leftMm: number };
export type PrintProfile = PrinterCalibration & { printableMm?: number; printableLeftMm?: number; printer?: string };

export function fitPrinterCalibration(calibration: PrinterCalibration, paper: 58 | 80, geometry: PrinterGeometry): PrintProfile {
  const { paperWidthMm, printableWidthMm, leftMm } = geometry;
  if (![paperWidthMm, printableWidthMm, leftMm].every(Number.isFinite) || leftMm < 0 ||
      printableWidthMm < 30 || leftMm + printableWidthMm > paperWidthMm + 0.5) {
    throw Error('Windows reported an invalid printable area. Check the selected printer.');
  }
  if (paperWidthMm > 100) return calibration;
  // Some drivers advertise a borderless nominal roll instead of the print
  // head. Only use the conservative roll estimate in that ambiguous case.
  const borderless = Math.abs(paperWidthMm - paper) < 0.6 && Math.abs(printableWidthMm - paperWidthMm) < 0.2;
  const printableMm = borderless ? Math.min(defaultPrintWidth(paper), printableWidthMm) : Math.min(paper, printableWidthMm);
  // Preview includes physical offsets. In GDI the origin is already printable.
  const printableLeftMm = leftMm + (printableWidthMm - printableMm) / 2 + (paper - paperWidthMm) / 2;
  return { ...calibration, printableMm, printableLeftMm };
}

async function geometryFor(printer: string, heightMm?: number) {
  const geometry = await invoke<PrinterGeometry | null>('native_printer_geometry', { printer, heightMm });
  if (!geometry) throw Error('Cannot read Windows paper settings. Check the printer before retrying.');
  return geometry;
}

// The server accepts nonnegative margins only. Restore this PC's correction
// on a synced zero, while respecting a new positive top margin from the server.
export function effectiveCalibration(scope: string, printer: string, saved?: PrinterCalibration): PrinterCalibration {
  const local = loadPrinterCalibration(scope, printer);
  if (!saved) return local;
  const top = local.margins?.top ?? 0;
  if (top < 0 && saved.margins?.top === 0) return { ...saved, margins: { ...saved.margins, top } };
  return saved;
}

export function syncedCalibration(profile?: PrinterCalibration) {
  if (!profile?.margins || profile.margins.top >= 0) return profile;
  return { ...profile, margins: { ...profile.margins, top: 0 } };
}

// One snapshot for the template choice and printable area. The Windows
// queue owns the loaded roll. A saved width only selects fixed-sheet layout.
export async function printTarget(scope: string, printer: string, selected: 32 | 48 = 48, saved?: PrinterCalibration) {
  const geometry = await geometryFor(printer);
  const width: 32 | 48 = geometry.paperWidthMm > 100 ? selected : geometry.paperWidthMm < 65 ? 32 : 48;
  const profile = fitPrinterCalibration(effectiveCalibration(scope, printer, saved), width === 32 ? 58 : 80, geometry);
  return { width, calibration: profile.printableMm === undefined ? profile : { ...profile, printer } };
}

export async function measuredProfile(profile: PrintProfile, width: 32 | 48, heightMm: number) {
  if (!profile.printer) return profile;
  const geometry = await geometryFor(profile.printer, heightMm);
  const revised = fitPrinterCalibration({ darkerText: profile.darkerText, margins: profile.margins }, width === 32 ? 58 : 80, geometry);
  if (!revised.printableMm || (geometry.paperWidthMm < 65) !== (width === 32)) {
    throw Error('Printer paper changed during layout. Check the roll before retrying.');
  }
  return { ...revised, printer: profile.printer };
}

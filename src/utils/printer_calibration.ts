import { invoke } from '@tauri-apps/api/core';
import { loadPrinterCalibration, type PrinterCalibration } from './receipt_calibration';
export { calibratedReceiptHtml, loadPrinterCalibration, savePrinterCalibration, printerCalibrationSchema, type PrinterCalibration } from './receipt_calibration';

type PrinterGeometry = { paperWidthMm: number; printableWidthMm: number; leftMm: number };

// The template already has at least 3 mm of padding on each side. Reserve
// only the additional nonprintable area reported for a matching narrow form.
export function fitPrinterCalibration(calibration: PrinterCalibration, paper: number, geometry: unknown): PrinterCalibration {
  if (!geometry || typeof geometry !== 'object') return calibration;
  const { paperWidthMm, printableWidthMm, leftMm } = geometry as PrinterGeometry;
  if (![paperWidthMm, printableWidthMm, leftMm].every(Number.isFinite)
      || Math.abs(paperWidthMm - paper) > 3 || printableWidthMm <= 0
      || leftMm < 0 || leftMm + printableWidthMm > paperWidthMm + 0.5) return calibration;
  const rightMm = Math.max(0, paperWidthMm - leftMm - printableWidthMm);
  const extra = (margin: number) => Math.max(0, Math.ceil((margin - 3) * 10) / 10);
  const left = calibration.left + extra(leftMm);
  const right = calibration.right + extra(rightMm + Math.max(0, paper - paperWidthMm));
  // An implausible driver geometry must not collapse the receipt.
  if (left + right > paper - 30) return calibration;
  return { ...calibration, left, right };
}

export async function printCalibration(scope: string, printer: string, width: 32 | 48) {
  const calibration = loadPrinterCalibration(scope, printer);
  const geometry = await invoke<PrinterGeometry | null>('native_printer_geometry', { printer }).catch(() => null);
  return fitPrinterCalibration(calibration, width === 32 ? 58 : 80, geometry);
}


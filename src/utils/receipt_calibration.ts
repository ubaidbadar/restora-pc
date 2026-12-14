import { z } from 'zod';

export const printerCalibrationSchema = z.object({
  top: z.number().min(0).max(10).default(0),
  right: z.number().min(0).max(8).default(0),
  bottom: z.number().min(0).max(10).default(0),
  left: z.number().min(0).max(8).default(0),
  darkerText: z.boolean().default(true),
});

export type PrinterCalibration = z.infer<typeof printerCalibrationSchema>;
const key = (scope: string, printer: string) => 'restora-printer-calibration:' + JSON.stringify([scope, printer]);

export function loadPrinterCalibration(scope: string, printer: string): PrinterCalibration {
  try {
    const parsed = printerCalibrationSchema.safeParse(JSON.parse(localStorage.getItem(key(scope, printer)) ?? '{}'));
    if (parsed.success) return parsed.data;
  } catch { /* An invalid or unavailable preference must not prevent printing. */ }
  return printerCalibrationSchema.parse({});
}

export function savePrinterCalibration(scope: string, printer: string, values: PrinterCalibration) {
  if (!scope) throw Error('Select your restaurant branch first');
  localStorage.setItem(key(scope, printer), JSON.stringify(printerCalibrationSchema.parse(values)));
}

// Browser dialogs cannot identify the chosen Windows queue. Store calibration
// by roll width on this browser, separately from native printer preferences.
export const loadBrowserCalibration = (paper: '58' | '80') => loadPrinterCalibration('browser', paper);
export const saveBrowserCalibration = (paper: '58' | '80', values: PrinterCalibration) => savePrinterCalibration('browser', paper, values);

export function calibratedReceiptHtml(html: string, calibration?: PrinterCalibration) {
  if (!calibration || html.includes('<style id="restora-printer-calibration">')) return html;
  const { top, right, bottom, left, darkerText } = calibration;
  const values = [top, right, bottom, left];
  if (!values.every(value => Number.isFinite(value) && value >= 0 && value <= 50)) throw Error('Invalid receipt calibration');
  // This is part of the measured document, not a driver margin applied
  // after measurement. The shared HTML templates remain unchanged.
  const contrast = darkerText ? `
    .brand-name,.brand-address,.brand-tax-ids,.meta-label,.meta-primary,.meta-secondary,
    .meta-value,.header-datetime,.items-table th,.items-table td,.item-name,
    .item-qty,.item-name small,.item-mod,.item-note,.summary-row,.total-row,
    .footer,.print-meta,.verify-info,.verify-title { color:#000 !important; }
    .brand-address,.meta-secondary,.header-datetime,.summary-label,.print-meta,
    .receipt .items-table td:not(.item-qty):not(.item-amount),.item-name small {
      font-weight:600 !important;
    }
    .meta-section,.items-table td,.footer { border-color:#555; }
    .is-void .item-qty,.is-void .item-name,.is-void .item-mod,.is-void .item-note {
      text-decoration:line-through;
    }
    .status-pill--updated,.diff-tag--add,.cancel-banner { color:#fff !important; }
  ` : '';
  return html.replace('</head>', '<style id="restora-printer-calibration">body{box-sizing:border-box;padding:' +
    values.map(value => value + 'mm').join(' ') + ' !important}' + contrast + '</style></head>');
}

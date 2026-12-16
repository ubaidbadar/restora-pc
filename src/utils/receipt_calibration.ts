import { z } from 'zod';

export const marginLimits = { top: 10, bottom: 10, left: 8, right: 8 } as const;
export const minimumTop = -6;
const distance = (max: number, min = 0) => z.number({ error: 'Enter a distance' })
  .min(min, 'Use ' + min + ' or more').max(max, 'Maximum ' + max + ' mm').multipleOf(0.1, 'Use one decimal place');
export const marginSchema = z.object({
  top: distance(marginLimits.top), bottom: distance(marginLimits.bottom),
  left: distance(marginLimits.left), right: distance(marginLimits.right),
});
export const desktopMarginSchema = marginSchema.extend({ top: distance(marginLimits.top, minimumTop) });
export type Margins = z.infer<typeof marginSchema>;
export const zeroMargins: Margins = { top: 0, bottom: 0, left: 0, right: 0 };

// A narrower job form may replace the original roll. Keep the tested
// 32 mm text area, reducing only the extra horizontal space if necessary.
export function fitMargins(margins: Margins, width: number) {
  const available = Math.max(0, width - 32);
  const sides = margins.left + margins.right;
  if (sides <= available) return margins;
  const left = available * margins.left / sides;
  return { ...margins, left, right: available - left };
}

export const printerCalibrationSchema = z.object({
  // Only explicitly saved, nested margins opt in. Ignore obsolete flat offsets.
  margins: desktopMarginSchema.optional(),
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

// Browser dialogs expose no printer caps. Centre the common 48/72 mm
// print area on the roll. GDI already starts at the printable origin.
export const defaultPrintWidth = (paper: 58 | 80) => paper === 58 ? 48 : 72;

export function calibratedReceiptHtml(html: string, calibration?: PrinterCalibration & { printableMm?: number; printableLeftMm?: number }, preview = false) {
  if (!calibration || html.includes('<style id="restora-printer-calibration">')) return html;
  const { darkerText, printableMm: width, printableLeftMm } = calibration;
  if (width !== undefined && (!Number.isFinite(width) || width < 30 || width > 80)) throw Error('Invalid printable width');
  const margins = fitMargins(desktopMarginSchema.parse(calibration.margins ?? zeroMargins), width ?? 48);
  const padding = [Math.max(0, margins.top), margins.right, margins.bottom, margins.left].map(mm => mm + 'mm').join(' ');
  // Padding is part of the measured body. The article carries only the
  // device insets in preview, since GDI starts at the printable origin.
  const extra = 'body { box-sizing:border-box; padding:' + padding + ' !important }';
  // Trim only the template's own top padding. Never shift ink outside the printable area.
  const trim = margins.top < 0 ? `
    body.light .receipt,body.standard .kot { padding-top:max(0mm, calc(3.5mm + ${margins.top}mm)) !important }
    body.professional .receipt { padding-top:max(0mm, calc(6mm + ${margins.top}mm)) !important }
    body.lite .kot { padding-top:max(0mm, calc(3mm + ${margins.top}mm)) !important }
  ` : '';
  const insets = (paper: 58 | 80) => {
    const gap = Math.max(0, paper - (width ?? defaultPrintWidth(paper)));
    const left = printableLeftMm !== undefined && Number.isFinite(printableLeftMm)
      ? Math.min(gap, Math.max(0, printableLeftMm)) : gap / 2;
    return left + 'mm ' + (gap - left) + 'mm';
  };
  const media = width === undefined || preview ? `
    body .receipt,body .kot { padding-inline:${insets(80)} !important }
    body.narrow .receipt,body.paper-58 .kot { padding-inline:${insets(58)} !important }
  ` : `
    html,body { width:${width}mm !important; margin:0 !important }
    body .receipt,body .kot { padding-inline:0 !important }
  `;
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
  return html.replace('</head>', '<style id="restora-printer-calibration">' + extra + trim + media + contrast + '</style></head>');
}

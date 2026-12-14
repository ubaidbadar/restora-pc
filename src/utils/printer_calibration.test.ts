// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { calibratedReceiptHtml, fitPrinterCalibration, loadPrinterCalibration, savePrinterCalibration } from './printer_calibration';

beforeEach(() => localStorage.clear());

describe('per-printer thermal calibration', () => {
  it('keeps independent offline preferences for each printer and branch', () => {
    const defaults = loadPrinterCalibration('branch', 'kitchen');
    savePrinterCalibration('branch', 'kitchen', { ...defaults, right: 3, darkerText: false });
    expect(loadPrinterCalibration('branch', 'kitchen')).toEqual({ ...defaults, right: 3, darkerText: false });
    expect(loadPrinterCalibration('branch', 'counter')).toEqual(defaults);
    expect(loadPrinterCalibration('other', 'kitchen')).toEqual(defaults);
  });
  it('adds only the hard margin exceeding the template padding and ignores fixed sheets', () => {
    const defaults = loadPrinterCalibration('branch', 'counter');
    expect(fitPrinterCalibration(defaults, 80, { paperWidthMm: 80, printableWidthMm: 71, leftMm: 2 })).toEqual({ ...defaults, right: 4 });
    expect(fitPrinterCalibration(defaults, 80, { paperWidthMm: 215.9, printableWidthMm: 200, leftMm: 5 })).toEqual(defaults);
  });
  it('embeds measured padding and contrast without altering the original document', () => {
    const html = '<html><head></head><body>Receipt</body></html>';
    const defaults = loadPrinterCalibration('branch', 'counter');
    expect(calibratedReceiptHtml(html, { ...defaults, top: 1, right: 4, bottom: 2, left: 3 })).toContain('padding:1mm 4mm 2mm 3mm !important');
    expect(calibratedReceiptHtml(html, defaults)).toContain('color:#000');
    expect(calibratedReceiptHtml(html, { ...defaults, darkerText: false })).not.toContain('color:#000');
    expect(calibratedReceiptHtml(html)).toBe(html);
  });
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getPrinterModes, setPrinterMode, getLocalPrinter, setLocalPrinter, getLocalPrintOptions, setLocalPrintOptions } from './printer_mode';

beforeEach(() => localStorage.clear());

describe('Windows printer modes', () => {
  it('defaults to driver mode, and persists each explicit thermal choice independently', () => {
    expect(getPrinterModes()).toEqual({});
    setPrinterMode('Kitchen', 'raw');
    setPrinterMode('Virtual printer', 'driver');
    expect(getPrinterModes()).toEqual({ Kitchen: 'raw', 'Virtual printer': 'driver' });
    setPrinterMode('Kitchen', 'driver');
    expect(getPrinterModes().Kitchen).toBe('driver');
  });

  it('keeps local receipt and kitchen destinations separate without a backend connection', () => {
    expect(getLocalPrinter('receipt')).toBeUndefined();
    setLocalPrinter('receipt', 'Custom virtual printer');
    setLocalPrinter('kitchen', 'Thermal');
    expect(getLocalPrinter('receipt')).toBe('Custom virtual printer');
    expect(getLocalPrinter('kitchen')).toBe('Thermal');
    setLocalPrinter('receipt', '');
    expect(getLocalPrinter('receipt')).toBeUndefined();
  });

  it('persists independent paper width and copy preferences, validates corrupt data', () => {
    expect(getLocalPrintOptions('receipt')).toEqual({ width: 48, copies: 1 });
    setLocalPrintOptions('receipt', { width: 32, copies: 3 });
    expect(getLocalPrintOptions('receipt')).toEqual({ width: 32, copies: 3 });
    expect(getLocalPrintOptions('kitchen')).toEqual({ width: 48, copies: 1 });
    localStorage.setItem('restora:windows-local-options:receipt', '{"width":99,"copies":50}');
    expect(getLocalPrintOptions('receipt')).toEqual({ width: 48, copies: 1 });
  });

  it('ignores corrupt settings and unsupported modes', () => {
    localStorage.setItem('restora:windows-printer-modes', '{');
    expect(getPrinterModes()).toEqual({});
    localStorage.setItem('restora:windows-printer-modes', '{"test":"invalid","thermal":"raw"}');
    expect(getPrinterModes()).toEqual({ thermal: 'raw' });
  });
});

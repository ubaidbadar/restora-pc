// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getPrinterModes, setPrinterMode, getLocalPrinter, setLocalPrinter } from './printer_mode';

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

  it('ignores corrupt settings and unsupported modes', () => {
    localStorage.setItem('restora:windows-printer-modes', '{');
    expect(getPrinterModes()).toEqual({});
    localStorage.setItem('restora:windows-printer-modes', '{"test":"invalid","thermal":"raw"}');
    expect(getPrinterModes()).toEqual({ thermal: 'raw' });
  });
});

import { describe, expect, it } from 'vitest';
import {
  MAX_AMOUNT_MINOR,
  formatMinor,
  formatMinorAbsolute,
  formatMoney,
  isSafeExcelNumber,
  minorToDecimalString,
  minorToInput,
  minorToNumber,
  parseAmountToMinor,
  parseMinorString,
} from '@/lib/money';

describe('parseAmountToMinor', () => {
  it('parses whole and decimal strings without floating point rounding', () => {
    expect(parseAmountToMinor('1234')).toEqual({ ok: true, value: 123400n });
    expect(parseAmountToMinor('1,234.5')).toEqual({ ok: true, value: 123450n });
    expect(parseAmountToMinor(' 0.01 ')).toEqual({ ok: true, value: 1n });
    expect(parseAmountToMinor('19.99')).toEqual({ ok: true, value: 1999n });
    expect(parseAmountToMinor('1,000,000.00')).toEqual({ ok: true, value: 100000000n });
    expect(parseAmountToMinor('12.')).toEqual({ ok: true, value: 1200n });
    expect(parseAmountToMinor('+25.50')).toEqual({ ok: true, value: 2550n });
  });

  it('handles values that would misbehave as floats (0.1 + 0.2 style inputs are strings)', () => {
    expect(parseAmountToMinor('0.30')).toEqual({ ok: true, value: 30n });
    expect(parseAmountToMinor('0.30000000000000004')).toEqual({
      ok: false,
      error: 'Amount cannot have more than 2 decimal places.',
    });
  });

  it('rejects empty, malformed, negative and scientific notation inputs', () => {
    expect(parseAmountToMinor('')).toEqual({ ok: false, error: 'Amount is required.' });
    expect(parseAmountToMinor('   ')).toEqual({ ok: false, error: 'Amount is required.' });
    expect(parseAmountToMinor(null)).toEqual({ ok: false, error: 'Amount is required.' });
    expect(parseAmountToMinor(undefined)).toEqual({ ok: false, error: 'Amount is required.' });
    expect(parseAmountToMinor('-5')).toEqual({ ok: false, error: 'Amount cannot be negative.' });
    expect(parseAmountToMinor('-0.01')).toEqual({ ok: false, error: 'Amount cannot be negative.' });
    expect(parseAmountToMinor('abc')).toEqual({ ok: false, error: 'Enter a valid amount (numbers only).' });
    expect(parseAmountToMinor('1e3')).toEqual({ ok: false, error: 'Enter a valid amount (numbers only).' });
    expect(parseAmountToMinor('1.2.3')).toEqual({ ok: false, error: 'Enter a valid amount (numbers only).' });
    expect(parseAmountToMinor('Rs. 100')).toEqual({ ok: false, error: 'Enter a valid amount (numbers only).' });
    expect(parseAmountToMinor(Number.NaN)).toEqual({ ok: false, error: 'Enter a valid amount.' });
    expect(parseAmountToMinor(Number.POSITIVE_INFINITY)).toEqual({ ok: false, error: 'Enter a valid amount.' });
    expect(parseAmountToMinor({})).toEqual({ ok: false, error: 'Enter a valid amount.' });
  });

  it('rejects more than two decimal places instead of rounding', () => {
    for (const value of ['1.234', '0.001', '99.999', '1.000']) {
      const result = parseAmountToMinor(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe('Amount cannot have more than 2 decimal places.');
    }
  });

  it('accepts zero only when explicitly allowed', () => {
    expect(parseAmountToMinor('0')).toEqual({ ok: false, error: 'Amount must be greater than zero.' });
    expect(parseAmountToMinor('0.00')).toEqual({ ok: false, error: 'Amount must be greater than zero.' });
    expect(parseAmountToMinor('0', { allowZero: true })).toEqual({ ok: true, value: 0n });
    expect(parseAmountToMinor('0.00', { allowZero: true })).toEqual({ ok: true, value: 0n });
  });

  it('enforces the maximum supported amount', () => {
    expect(parseAmountToMinor('9999999999999.99')).toEqual({ ok: true, value: MAX_AMOUNT_MINOR });
    expect(parseAmountToMinor('9999999999999.99').ok && MAX_AMOUNT_MINOR).toBe(999_999_999_999_999n);
    expect(parseAmountToMinor('10000000000000')).toEqual({
      ok: false,
      error: 'Amount is too large. Maximum is 9,999,999,999,999.99.',
    });
    expect(parseAmountToMinor('9999999999999.999').ok).toBe(false);
  });

  it('converts finite numeric inputs through their decimal string representation', () => {
    expect(parseAmountToMinor(12.34)).toEqual({ ok: true, value: 1234n });
    expect(parseAmountToMinor(100)).toEqual({ ok: true, value: 10000n });
    expect(parseAmountToMinor(0, { allowZero: true })).toEqual({ ok: true, value: 0n });
  });
});

describe('minor unit conversion and formatting', () => {
  it('parses stored minor strings safely', () => {
    expect(parseMinorString('12345')).toBe(12345n);
    expect(parseMinorString('-500')).toBe(-500n);
    expect(parseMinorString(42n)).toBe(42n);
    expect(() => parseMinorString('12.5')).toThrow();
    expect(() => parseMinorString('abc')).toThrow();
  });

  it('converts minor units to decimal strings', () => {
    expect(minorToDecimalString(150050n)).toBe('1500.50');
    expect(minorToDecimalString(-150050n)).toBe('-1500.50');
    expect(minorToDecimalString(5n)).toBe('0.05');
    expect(minorToDecimalString(0n)).toBe('0.00');
    expect(minorToInput(0n)).toBe('');
    expect(minorToInput(12345n)).toBe('123.45');
    expect(minorToInput(-1n)).toBe('-0.01');
  });

  it('formats grouped amounts', () => {
    expect(formatMinor(150050n)).toBe('1,500.50');
    expect(formatMinor(-150050n)).toBe('-1,500.50');
    expect(formatMinor(123456789n)).toBe('1,234,567.89');
    expect(formatMinor(150000n, { showDecimals: false })).toBe('1,500');
    expect(formatMinor(150050n, { showDecimals: false })).toBe('1,500.50');
    expect(formatMinorAbsolute(-987654n)).toBe('9,876.54');
    expect(formatMinorAbsolute(50n)).toBe('0.50');
  });

  it('formats money with a currency symbol', () => {
    expect(formatMoney(150050n)).toBe('Rs. 1,500.50');
    expect(formatMoney(-150050n)).toBe('-Rs. 1,500.50');
    expect(formatMoney(0n)).toBe('Rs. 0.00');
    expect(formatMoney(100000n, '$')).toBe('$ 1,000.00');
    expect(formatMoney(-100000n, '')).toBe('-1,000.00');
  });

  it('converts to major-unit numbers only within the safe range', () => {
    expect(minorToNumber(12345n)).toBe(123.45);
    expect(minorToNumber(-500n)).toBe(-5);
    expect(isSafeExcelNumber(MAX_AMOUNT_MINOR)).toBe(true);
    expect(isSafeExcelNumber(-MAX_AMOUNT_MINOR)).toBe(true);
    expect(isSafeExcelNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBe(false);
    expect(() => minorToNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow();
  });
});

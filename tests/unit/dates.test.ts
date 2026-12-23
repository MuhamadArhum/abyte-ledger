import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  dateStamp,
  describeRange,
  endOfFinancialYear,
  endOfMonth,
  endOfWeek,
  endOfYear,
  fileTimestamp,
  formatDateString,
  formatDateTime,
  formatInstantDate,
  getTimeInTimeZone,
  getTodayInTimeZone,
  isDateInRange,
  isValidDateString,
  isValidTimeZone,
  listMonthKeys,
  monthKey,
  monthKeyLabel,
  monthLabel,
  resolvePresetRange,
  startOfFinancialYear,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from '@/lib/dates';

describe('date string validation', () => {
  it('accepts real ISO calendar dates including leap days', () => {
    expect(isValidDateString('2026-12-17')).toBe(true);
    expect(isValidDateString('2024-02-29')).toBe(true);
    expect(isValidDateString('2000-02-29')).toBe(true);
  });

  it('rejects malformed and impossible dates', () => {
    expect(isValidDateString('2025-02-29')).toBe(false);
    expect(isValidDateString('1900-02-29')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('2026-04-31')).toBe(false);
    expect(isValidDateString('2026-00-10')).toBe(false);
    expect(isValidDateString('2026-1-5')).toBe(false);
    expect(isValidDateString('17-12-2026')).toBe(false);
    expect(isValidDateString('2026-12-17T00:00:00Z')).toBe(false);
    expect(isValidDateString('')).toBe(false);
    expect(isValidDateString(null)).toBe(false);
    expect(isValidDateString(20261217)).toBe(false);
  });
});

describe('timezone-aware today/time', () => {
  it('resolves today in Asia/Karachi across the UTC day boundary', () => {
    const instant = new Date('2026-12-17T20:30:00.000Z');
    expect(getTodayInTimeZone('Asia/Karachi', instant)).toBe('2026-12-18');
    expect(getTodayInTimeZone('UTC', instant)).toBe('2026-12-17');
    expect(getTimeInTimeZone('Asia/Karachi', instant)).toBe('01:30');
    expect(getTimeInTimeZone('UTC', instant)).toBe('20:30');
  });

  it('handles midnight and noon notation', () => {
    const instant = new Date('2026-12-17T20:05:09.000Z');
    expect(formatDateTime(instant, 'Asia/Karachi', 'DD-MM-YYYY')).toBe('18-12-2026 01:05 AM');
    expect(formatDateTime(instant, 'UTC', 'DD-MM-YYYY')).toBe('17-12-2026 08:05 PM');
    expect(formatDateTime('2026-12-17T00:00:00.000Z', 'UTC')).toBe('17-12-2026 12:00 AM');
    expect(formatDateTime('2026-12-17T12:30:00.000Z', 'UTC')).toBe('17-12-2026 12:30 PM');
    expect(formatInstantDate(instant, 'Asia/Karachi', 'YYYY-MM-DD')).toBe('2026-12-18');
    expect(formatInstantDate(null)).toBe('\u2014');
    expect(formatDateTime('not-a-date')).toBe('\u2014');
  });

  it('validates IANA timezones', () => {
    expect(isValidTimeZone('Asia/Karachi')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });

  it('produces compact file timestamps in the chosen zone', () => {
    expect(fileTimestamp('Asia/Karachi', new Date('2026-12-17T20:05:09.000Z'))).toBe('2026-12-18-010509');
    expect(fileTimestamp('UTC', new Date('2026-12-17T20:05:09.000Z'))).toBe('2026-12-17-200509');
    expect(dateStamp('Asia/Karachi', new Date('2026-12-17T20:05:09.000Z'))).toBe('2026-12-18');
  });
});

describe('date arithmetic', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('computes month boundaries', () => {
    expect(startOfMonth('2026-12-17')).toBe('2026-12-01');
    expect(endOfMonth('2026-12-17')).toBe('2026-12-31');
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonth('2024-02-10')).toBe('2024-02-29');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('computes year and Monday-based weeks', () => {
    expect(startOfYear('2026-07-04')).toBe('2026-01-01');
    expect(endOfYear('2026-07-04')).toBe('2026-12-31');
    // 2026-03-15 is a Sunday -> week runs Monday 2026-03-09 to Sunday 2026-03-15
    expect(startOfWeek('2026-03-15')).toBe('2026-03-09');
    expect(endOfWeek('2026-03-15')).toBe('2026-03-15');
    // 2026-03-09 is a Monday
    expect(startOfWeek('2026-03-09')).toBe('2026-03-09');
    expect(endOfWeek('2026-03-09')).toBe('2026-03-15');
  });

  it('computes financial years with a configurable start month', () => {
    expect(startOfFinancialYear('2026-06-30', 7)).toBe('2025-07-01');
    expect(endOfFinancialYear('2026-06-30', 7)).toBe('2026-06-30');
    expect(startOfFinancialYear('2026-07-01', 7)).toBe('2026-07-01');
    expect(endOfFinancialYear('2026-07-01', 7)).toBe('2027-06-30');
    expect(startOfFinancialYear('2026-03-15', 1)).toBe('2026-01-01');
    expect(endOfFinancialYear('2026-03-15', 1)).toBe('2026-12-31');
  });
});

describe('resolvePresetRange', () => {
  const today = '2026-03-15'; // Sunday

  it('resolves daily, weekly and monthly presets', () => {
    expect(resolvePresetRange('today', today)).toEqual({ startDate: '2026-03-15', endDate: '2026-03-15' });
    expect(resolvePresetRange('yesterday', today)).toEqual({ startDate: '2026-03-14', endDate: '2026-03-14' });
    expect(resolvePresetRange('this_week', today)).toEqual({ startDate: '2026-03-09', endDate: '2026-03-15' });
    expect(resolvePresetRange('this_month', today)).toEqual({ startDate: '2026-03-01', endDate: '2026-03-31' });
    expect(resolvePresetRange('last_month', today)).toEqual({ startDate: '2026-02-01', endDate: '2026-02-28' });
  });

  it('resolves last month across a year boundary', () => {
    expect(resolvePresetRange('last_month', '2026-01-10')).toEqual({
      startDate: '2025-12-01',
      endDate: '2025-12-31',
    });
  });

  it('uses the financial year for this_year', () => {
    expect(resolvePresetRange('this_year', today, 7)).toEqual({
      startDate: '2025-07-01',
      endDate: '2026-06-30',
    });
    expect(resolvePresetRange('this_year', '2026-07-01', 7)).toEqual({
      startDate: '2026-07-01',
      endDate: '2027-06-30',
    });
    expect(resolvePresetRange('this_year', today, 1)).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
  });
});

describe('date formatting and labels', () => {
  it('formats ISO date strings in the three supported formats', () => {
    expect(formatDateString('2026-12-17', 'DD-MM-YYYY')).toBe('17-12-2026');
    expect(formatDateString('2026-12-17', 'MM-DD-YYYY')).toBe('12-17-2026');
    expect(formatDateString('2026-12-17', 'YYYY-MM-DD')).toBe('2026-12-17');
    expect(formatDateString('2026-12-17')).toBe('17-12-2026');
    expect(formatDateString('2026-12-17', 'UNKNOWN')).toBe('17-12-2026');
    expect(formatDateString(null)).toBe('\u2014');
    expect(formatDateString('')).toBe('\u2014');
    expect(formatDateString('bad')).toBe('\u2014');
  });

  it('describes ranges', () => {
    expect(describeRange('2026-01-01', '2026-01-31', 'DD-MM-YYYY')).toBe('01-01-2026 to 31-01-2026');
    expect(describeRange('2026-01-01', null, 'YYYY-MM-DD')).toBe('From 2026-01-01');
    expect(describeRange(null, '2026-01-31', 'DD-MM-YYYY')).toBe('Up to 31-01-2026');
    expect(describeRange(null, null)).toBe('All Dates');
  });

  it('builds month labels and keys', () => {
    expect(monthKey('2026-12-17')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('Dec 2026');
    expect(monthKeyLabel('2026-03-15')).toBe('March 2026');
    expect(monthLabel('bad')).toBe('bad');
    expect(listMonthKeys('2025-11-15', '2026-02-03')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(listMonthKeys('2026-01-01', '2026-01-31')).toEqual(['2026-01']);
  });

  it('checks date range inclusion inclusively', () => {
    expect(isDateInRange('2026-01-01', '2026-01-01', '2026-01-31')).toBe(true);
    expect(isDateInRange('2026-01-31', '2026-01-01', '2026-01-31')).toBe(true);
    expect(isDateInRange('2026-02-01', '2026-01-01', '2026-01-31')).toBe(false);
    expect(isDateInRange('2025-12-31', '2026-01-01', '2026-01-31')).toBe(false);
    expect(isDateInRange('2026-01-15', null, null)).toBe(true);
  });
});

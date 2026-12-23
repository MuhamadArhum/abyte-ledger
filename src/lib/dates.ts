/**
 * Date utilities.
 *
 * Accounting dates are date-only ISO strings (YYYY-MM-DD). They are compared
 * and stored as strings so that timezone conversions can never shift a
 * transaction to another day. "Today" is resolved in the configured timezone
 * (Asia/Karachi by default).
 */

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parts(date: Date, timeZone: string): Record<string, string> {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return out;
}

/** Today's date (YYYY-MM-DD) in the given IANA timezone. */
export function getTodayInTimeZone(timeZone = 'Asia/Karachi', now: Date = new Date()): string {
  try {
    const p = parts(now, timeZone);
    return `${p.year}-${p.month}-${p.day}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Current time (HH:mm) in the given timezone. */
export function getTimeInTimeZone(timeZone = 'Asia/Karachi', now: Date = new Date()): string {
  try {
    const p = parts(now, timeZone);
    return `${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
  } catch {
    return now.toISOString().slice(11, 16);
  }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function toUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtcDate(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const dt = toUtcDate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtcDate(dt);
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(d, last);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function startOfYear(iso: string): string {
  return `${iso.slice(0, 4)}-01-01`;
}

export function endOfYear(iso: string): string {
  return `${iso.slice(0, 4)}-12-31`;
}

/** Monday-based start of week. */
export function startOfWeek(iso: string): string {
  const dt = toUtcDate(iso);
  const dow = dt.getUTCDay(); // 0 = Sunday
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDays(iso, diff);
}

export function endOfWeek(iso: string): string {
  return addDays(startOfWeek(iso), 6);
}

/** Start of the financial year containing `iso` given a 1-12 start month (7 = July). */
export function startOfFinancialYear(iso: string, startMonth: number): string {
  const [y, m] = iso.split('-').map(Number);
  const startYear = m >= startMonth ? y : y - 1;
  return `${startYear}-${String(startMonth).padStart(2, '0')}-01`;
}

export function endOfFinancialYear(iso: string, startMonth: number): string {
  const start = startOfFinancialYear(iso, startMonth);
  return addDays(addMonths(start, 12), -1);
}

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

/** Resolve a dashboard/report date preset into an inclusive [startDate, endDate]. */
export function resolvePresetRange(
  preset: DatePreset,
  today: string,
  financialYearStartMonth = 7,
): { startDate: string; endDate: string } {
  switch (preset) {
    case 'today':
      return { startDate: today, endDate: today };
    case 'yesterday': {
      const d = addDays(today, -1);
      return { startDate: d, endDate: d };
    }
    case 'this_week':
      return { startDate: startOfWeek(today), endDate: endOfWeek(today) };
    case 'last_month': {
      const prev = addMonths(startOfMonth(today), -1);
      return { startDate: startOfMonth(prev), endDate: endOfMonth(prev) };
    }
    case 'this_year':
      return {
        startDate: startOfFinancialYear(today, financialYearStartMonth),
        endDate: endOfFinancialYear(today, financialYearStartMonth),
      };
    case 'this_month':
    default:
      return { startDate: startOfMonth(today), endDate: endOfMonth(today) };
  }
}

/** Format ISO date (YYYY-MM-DD) according to a display format. Returns "—" for empty values. */
export function formatDateString(iso: string | null | undefined, format = 'DD-MM-YYYY'): string {
  if (!iso || !isValidDateString(iso)) return '—';
  const [y, m, d] = iso.split('-');
  switch (format) {
    case 'MM-DD-YYYY':
      return `${m}-${d}-${y}`;
    case 'YYYY-MM-DD':
      return `${y}-${m}-${d}`;
    case 'DD-MM-YYYY':
    default:
      return `${d}-${m}-${y}`;
  }
}

/** Format an instant (Date or ISO timestamp) as date + time in the configured timezone. */
export function formatDateTime(
  value: Date | string | null | undefined,
  timeZone = 'Asia/Karachi',
  format = 'DD-MM-YYYY',
): string {
  if (!value) return '—';
  const dt = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    const p = parts(dt, timeZone);
    const date = formatDateString(`${p.year}-${p.month}-${p.day}`, format);
    const hour24 = Number(p.hour === '24' ? '00' : p.hour);
    const suffix = hour24 >= 12 ? 'PM' : 'AM';
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return `${date} ${String(hour12).padStart(2, '0')}:${p.minute} ${suffix}`;
  } catch {
    return dt.toISOString();
  }
}

/** Format an instant as date only in the configured timezone. */
export function formatInstantDate(
  value: Date | string | null | undefined,
  timeZone = 'Asia/Karachi',
  format = 'DD-MM-YYYY',
): string {
  if (!value) return '—';
  const dt = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    const p = parts(dt, timeZone);
    return formatDateString(`${p.year}-${p.month}-${p.day}`, format);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

/** Human label for a date range. */
export function describeRange(startDate?: string | null, endDate?: string | null, format = 'DD-MM-YYYY'): string {
  if (startDate && endDate) return `${formatDateString(startDate, format)} to ${formatDateString(endDate, format)}`;
  if (startDate) return `From ${formatDateString(startDate, format)}`;
  if (endDate) return `Up to ${formatDateString(endDate, format)}`;
  return 'All Dates';
}

/** Month key (YYYY-MM) for a date string. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return `${MONTH_SHORT[m - 1] ?? m} ${y}`;
}

export function monthLongLabel(month: number): string {
  return MONTH_LONG[month - 1] ?? String(month);
}

export function monthKeyLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTH_LONG[(m || 1) - 1] ?? m} ${y}`;
}

/** Inclusive list of YYYY-MM keys between two dates. */
export function listMonthKeys(startDate: string, endDate: string, maxMonths = 60): string[] {
  const keys: string[] = [];
  let cur = startOfMonth(startDate);
  const last = startOfMonth(endDate);
  let guard = 0;
  while (cur <= last && guard < maxMonths) {
    keys.push(cur.slice(0, 7));
    cur = addMonths(cur, 1);
    guard += 1;
  }
  return keys;
}

export function isDateInRange(date: string, startDate?: string | null, endDate?: string | null): boolean {
  if (startDate && date < startDate) return false;
  if (endDate && date > endDate) return false;
  return true;
}

/** Compact timestamp for filenames: YYYY-MM-DD-HHMMSS in the given timezone. */
export function fileTimestamp(timeZone = 'Asia/Karachi', now: Date = new Date()): string {
  try {
    const p = parts(now, timeZone);
    return `${p.year}-${p.month}-${p.day}-${p.hour === '24' ? '00' : p.hour}${p.minute}${p.second ?? '00'}`;
  } catch {
    return now.toISOString().replace(/[:T]/g, '-').slice(0, 19);
  }
}

export function dateStamp(timeZone = 'Asia/Karachi', now: Date = new Date()): string {
  return getTodayInTimeZone(timeZone, now);
}

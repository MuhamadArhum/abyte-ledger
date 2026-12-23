export const APP_NAME = 'Abyte Ledger';
export const DEVELOPER_NAME = 'AbyteSol';
export const TAGLINE = 'Innovate. Connect. Grow.';

export const ACCOUNT_TYPES = [
  { value: 'PERSONAL', label: 'Personal' },
  { value: 'CUSTOMER', label: 'Customer' },
  { value: 'SUPPLIER', label: 'Supplier' },
  { value: 'EMPLOYEE', label: 'Employee' },
  { value: 'BUSINESS', label: 'Business' },
  { value: 'OTHER', label: 'Other' },
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number]['value'];
export const ACCOUNT_TYPE_VALUES = ACCOUNT_TYPES.map((t) => t.value) as [AccountType, ...AccountType[]];

export const TRANSACTION_TYPES = [
  { value: 'DEBIT', label: 'Debit' },
  { value: 'CREDIT', label: 'Credit' },
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number]['value'];
export const TRANSACTION_TYPE_VALUES = ['DEBIT', 'CREDIT'] as const;

export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'ONLINE_PAYMENT', label: 'Online Payment' },
  { value: 'OTHER', label: 'Other' },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];
export const PAYMENT_METHOD_VALUES = PAYMENT_METHODS.map((m) => m.value) as [PaymentMethod, ...PaymentMethod[]];

export const PARTY_STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ARCHIVED', label: 'Archived' },
] as const;
export type PartyStatus = (typeof PARTY_STATUSES)[number]['value'];
export const PARTY_STATUS_VALUES = ['ACTIVE', 'ARCHIVED'] as const;

export const OPENING_BALANCE_TYPES = [
  { value: 'DEBIT', label: 'Debit (Receivable)' },
  { value: 'CREDIT', label: 'Credit (Payable)' },
] as const;

export const BALANCE_FILTERS = [
  { value: 'ALL', label: 'All Balances' },
  { value: 'RECEIVABLE', label: 'Receivable Accounts' },
  { value: 'PAYABLE', label: 'Payable Accounts' },
  { value: 'SETTLED', label: 'Settled Accounts' },
] as const;
export type BalanceFilter = (typeof BALANCE_FILTERS)[number]['value'];

export const DATE_FORMATS = [
  { value: 'DD-MM-YYYY', label: 'DD-MM-YYYY (e.g. 17-12-2026)' },
  { value: 'MM-DD-YYYY', label: 'MM-DD-YYYY (e.g. 12-17-2026)' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-12-17)' },
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number]['value'];
export const DATE_FORMAT_VALUES = DATE_FORMATS.map((d) => d.value) as [DateFormat, ...DateFormat[]];

export const THEMES = [
  { value: 'LIGHT', label: 'Light' },
  { value: 'DARK', label: 'Dark' },
  { value: 'SYSTEM', label: 'System Default' },
] as const;
export type ThemeSetting = (typeof THEMES)[number]['value'];
export const THEME_VALUES = THEMES.map((t) => t.value) as [ThemeSetting, ...ThemeSetting[]];

export const TIMEZONES = [
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'UTC',
] as const;

export const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
] as const;

export const DASHBOARD_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year (Financial Year)' },
  { value: 'custom', label: 'Custom Date Range' },
] as const;
export type DashboardPreset = (typeof DASHBOARD_PRESETS)[number]['value'];

export const DEFAULT_SETTINGS = {
  id: 'singleton',
  companyName: APP_NAME,
  companyLogo: null as string | null,
  phone: null as string | null,
  email: null as string | null,
  address: null as string | null,
  currency: 'PKR',
  currencySymbol: 'Rs.',
  dateFormat: 'DD-MM-YYYY' as DateFormat,
  timezone: 'Asia/Karachi',
  financialYearStartMonth: 7,
  theme: 'SYSTEM' as ThemeSetting,
};

export const LEDGER_PRESETS = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year (Financial Year)' },
  { value: 'custom', label: 'Custom Range' },
] as const;
export type LedgerPreset = (typeof LEDGER_PRESETS)[number]['value'];

export const DEFAULT_PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
export const LEDGER_PAGE_SIZE_OPTIONS = [25, 50, 100, 250] as const;

export const MAX_LOGO_BYTES = 300 * 1024; // 300 KB
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_JSON_BODY_BYTES = 512 * 1024; // 512 KB (settings may include a logo data URL)

export const ENTITY_TYPES = {
  PARTY: 'PARTY',
  TRANSACTION: 'TRANSACTION',
  SETTINGS: 'SETTINGS',
  BACKUP: 'BACKUP',
} as const;

export const HISTORY_ACTIONS = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  RESTORE: 'RESTORE',
  ARCHIVE: 'ARCHIVE',
  UNARCHIVE: 'UNARCHIVE',
  IMPORT: 'IMPORT',
  SETTINGS_UPDATE: 'SETTINGS_UPDATE',
} as const;

export function labelFor(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined,
  fallback = '—',
): string {
  if (!value) return fallback;
  return options.find((o) => o.value === value)?.label ?? fallback;
}

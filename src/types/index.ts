import type { BalanceKind } from '@/lib/accounting';
import type { AccountType, DateFormat, PartyStatus, PaymentMethod, ThemeSetting, TransactionType } from '@/constants';
import type { ReportType } from '@/validations/report';

/** All monetary values in DTOs are decimal strings of integer minor units (paisa). */

export type PartyDTO = {
  id: string;
  partyCode: string;
  name: string;
  accountType: AccountType;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Non-negative opening balance magnitude in paisa (string). */
  openingBalanceMinor: string;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  openingBalanceDate: string | null;
  notes: string | null;
  status: PartyStatus;
  createdAt: string;
  updatedAt: string;
  totalDebitMinor: string;
  totalCreditMinor: string;
  balanceMinor: string;
  balanceKind: BalanceKind;
  transactionCount: number;
};

export type PartyOptionDTO = {
  id: string;
  partyCode: string;
  name: string;
  accountType: AccountType;
  status: PartyStatus;
  balanceMinor: string;
  balanceKind: BalanceKind;
};

export type PartyListResult = {
  items: PartyDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type TransactionDTO = {
  id: string;
  transactionNumber: string;
  partyId: string;
  transactionDate: string;
  transactionType: TransactionType;
  amountMinor: string;
  description: string;
  narration: string | null;
  referenceNumber: string | null;
  paymentMethod: PaymentMethod | null;
  notes: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  party: {
    id: string;
    partyCode: string;
    name: string;
    status: PartyStatus;
  };
};

export type TransactionListResult = {
  items: TransactionDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totals: {
    debitMinor: string;
    creditMinor: string;
    count: number;
  };
};

export type LedgerRowDTO = {
  kind: 'OPENING' | 'TRANSACTION';
  key: string;
  transactionId: string | null;
  date: string;
  transactionNumber: string | null;
  description: string;
  narration: string | null;
  serial: number | null;
  reference: string | null;
  paymentMethod: string | null;
  debitMinor: string;
  creditMinor: string;
  balanceMinor: string;
  balanceKind: BalanceKind;
};

export type LedgerPartyDTO = {
  id: string;
  partyCode: string;
  name: string;
  accountType: AccountType;
  phone: string | null;
  email: string | null;
  address: string | null;
  status: PartyStatus;
  openingBalanceMinor: string;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  openingBalanceDate: string | null;
};

export type LedgerResultDTO = {
  party: LedgerPartyDTO;
  startDate: string | null;
  endDate: string | null;
  today: string;
  originalOpeningBalanceMinor: string;
  periodOpeningBalanceMinor: string;
  openingAdjustmentMinor: string;
  openingBalanceMinor: string;
  totalDebitMinor: string;
  totalCreditMinor: string;
  closingBalanceMinor: string;
  closingKind: BalanceKind;
  rows: LedgerRowDTO[];
  search: string;
  officialRowCount: number;
  totalRows: number;
  page: number;
  pageSize: number;
  totalPages: number;
  generatedAt: string;
};

export type DashboardDTO = {
  range: {
    startDate: string;
    endDate: string;
    preset: string;
    label: string;
  };
  today: string;
  cards: {
    totalParties: number;
    activeParties: number;
    totalDebitMinor: string;
    totalCreditMinor: string;
    receivablesMinor: string;
    payablesMinor: string;
    netOutstandingMinor: string;
    todayDebitMinor: string;
    todayCreditMinor: string;
  };
  charts: {
    monthly: Array<{
      month: string;
      label: string;
      debitMinor: string;
      creditMinor: string;
      transactionCount: number;
    }>;
    receivablesMinor: string;
    payablesMinor: string;
  };
  recentTransactions: TransactionDTO[];
  outstandingParties: Array<{
    partyId: string;
    partyCode: string;
    name: string;
    accountType: AccountType;
    balanceMinor: string;
    balanceKind: BalanceKind;
  }>;
};

export type SettingsDTO = {
  id: string;
  companyName: string;
  companyLogo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  currency: string;
  currencySymbol: string;
  dateFormat: DateFormat;
  timezone: string;
  financialYearStartMonth: number;
  theme: ThemeSetting;
  createdAt: string;
  updatedAt: string;
  hasFinancialRecords: boolean;
};

export type ChangeHistoryDTO = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  previousData: string | null;
  newData: string | null;
  createdAt: string;
};

export type ChangeHistoryListResult = {
  items: ChangeHistoryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type DatabaseInfoDTO = {
  fileName: string;
  mainBytes: number;
  walBytes: number;
  totalBytes: number;
  journalMode: string;
  foreignKeys: boolean;
  busyTimeoutMs: number;
  synchronous: string;
  counts: {
    parties: number;
    activeParties: number;
    archivedParties: number;
    transactions: number;
    deletedTransactions: number;
    changeHistory: number;
  };
  sequences: Array<{ name: string; currentValue: number }>;
  schemaVersion: string | null;
  integrityOk: boolean;
  serverTime: string;
};

export type ReportCell = {
  isoDate?: string;
  text: string;
  /** Numeric value (major units) for Excel export when safely representable. */
  numeric?: number | null;
  numericType?: 'money' | 'moneySigned' | 'balance' | 'int';
  align?: 'left' | 'right' | 'center';
};

export type ReportRowKind = 'data' | 'opening' | 'total' | 'section';

export type ReportRow = {
  cells: ReportCell[];
  kind?: ReportRowKind;
};

export type ReportColumn = {
  key: string;
  header: string;
  align: 'left' | 'right' | 'center';
};

export type ReportSummaryItem = {
  label: string;
  value: string;
};

export type ReportPagination = {
  page: number;
  pageSize: number;
  totalRows: number;
  totalPages: number;
};

export type ReportResult = {
  type: ReportType;
  title: string;
  subtitle: string;
  dateRangeLabel: string;
  filterSummary: string[];
  generatedAt: string;
  orientation: 'portrait' | 'landscape';
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow[];
  summary: ReportSummaryItem[];
  fileBaseName: string;
  pagination: ReportPagination;
  emptyMessage: string;
  notes: string[];
};

export type AppSettingsContext = {
  companyName: string;
  companyLogo: string | null;
  currency: string;
  currencySymbol: string;
  dateFormat: DateFormat;
  timezone: string;
  theme: ThemeSetting;
};

export type ApiSuccess<T> = { success: true; data: T };
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

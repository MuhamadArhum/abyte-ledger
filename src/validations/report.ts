import { optionalAmountString } from './transaction';
import { z } from 'zod';
import { ACCOUNT_TYPE_VALUES, PAYMENT_METHOD_VALUES } from '@/constants';
import { isValidDateString } from '@/lib/dates';

export const REPORT_TYPES = [
  'party-ledger',
  'parties',
  'debit',
  'credit',
  'receivables',
  'payables',
  'transactions',
  'daily',
  'monthly',
  'yearly',
  'custom',
  'settled',
  'outstanding',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const reportTypeSchema = z.enum(REPORT_TYPES);

export const REPORT_META: Record<
  ReportType,
  { title: string; description: string; orientation: 'portrait' | 'landscape'; filePrefix: string }
> = {
  'party-ledger': {
    title: 'Individual Party Ledger Report',
    description: 'Complete debit and credit statement with running balance for one party.',
    orientation: 'landscape',
    filePrefix: 'Party-Ledger',
  },
  parties: {
    title: 'All Parties Balance Report',
    description: 'All party accounts with opening, debit, credit and closing balances.',
    orientation: 'landscape',
    filePrefix: 'All-Parties-Balance',
  },
  debit: {
    title: 'Debit Transactions Report',
    description: 'All debit entries within the selected period.',
    orientation: 'landscape',
    filePrefix: 'Debit-Transactions',
  },
  credit: {
    title: 'Credit Transactions Report',
    description: 'All credit entries within the selected period.',
    orientation: 'landscape',
    filePrefix: 'Credit-Transactions',
  },
  receivables: {
    title: 'Receivables Report',
    description: 'Parties from whom money is receivable.',
    orientation: 'landscape',
    filePrefix: 'Receivables-Report',
  },
  payables: {
    title: 'Payables Report',
    description: 'Parties to whom money is payable.',
    orientation: 'landscape',
    filePrefix: 'Payables-Report',
  },
  transactions: {
    title: 'Transactions Report',
    description: 'All valid transactions for the selected filters.',
    orientation: 'landscape',
    filePrefix: 'Transactions-Report',
  },
  daily: {
    title: 'Daily Transactions Report',
    description: 'Transactions for a single selected day.',
    orientation: 'landscape',
    filePrefix: 'Daily-Transactions',
  },
  monthly: {
    title: 'Monthly Transactions Report',
    description: 'Monthly debit and credit activity summary.',
    orientation: 'portrait',
    filePrefix: 'Monthly-Transactions',
  },
  yearly: {
    title: 'Yearly Transactions Report',
    description: 'Yearly debit and credit activity summary.',
    orientation: 'portrait',
    filePrefix: 'Yearly-Transactions',
  },
  custom: {
    title: 'Custom Date Range Report',
    description: 'Transactions between the selected start and end dates.',
    orientation: 'landscape',
    filePrefix: 'Custom-Range-Transactions',
  },
  settled: {
    title: 'Settled Accounts Report',
    description: 'Parties whose balance is zero.',
    orientation: 'landscape',
    filePrefix: 'Settled-Accounts-Report',
  },
  outstanding: {
    title: 'Outstanding Balances Report',
    description: 'All parties with a non-zero balance.',
    orientation: 'landscape',
    filePrefix: 'Outstanding-Balances-Report',
  },
};

const optionalDateParam = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .trim()
    .refine((v) => isValidDateString(v), { message: 'Enter a valid date (YYYY-MM-DD).' })
    .optional(),
);

const optionalPartyId = z.preprocess(
  (value) => (typeof value === 'string' && (value.trim() === '' || value === 'ALL') ? undefined : value),
  z.string().trim().max(64).optional(),
);

const reportFields = {
  q: z.string().trim().max(100).optional(),
  minAmount: optionalAmountString,
  maxAmount: optionalAmountString,
  startDate: optionalDateParam,
  endDate: optionalDateParam,
  partyId: optionalPartyId,
  accountType: z.enum(['ALL', ...ACCOUNT_TYPE_VALUES]).default('ALL'),
  transactionType: z.enum(['ALL', 'DEBIT', 'CREDIT']).default('ALL'),
  paymentMethod: z
    .enum(['ALL', ...PAYMENT_METHOD_VALUES])

    .default('ALL'),
  balanceType: z.enum(['ALL', 'RECEIVABLE', 'PAYABLE', 'SETTLED']).default('ALL'),
  partyStatus: z.enum(['ALL', 'ACTIVE', 'ARCHIVED']).default('ALL'),
};

export const reportParamsSchema = z
  .object({
    ...reportFields,
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((v) => [10, 20, 25, 50, 100, 200].includes(v))

      .default(10),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.endDate && data.startDate > data.endDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date cannot be before start date.' });
    }
  });

export type ReportParams = z.output<typeof reportParamsSchema>;
export type ReportParamsInput = z.input<typeof reportParamsSchema>;

export const reportExportQuerySchema = z
  .object({
    type: reportTypeSchema,
    format: z.enum(['pdf', 'xlsx']),
    ...reportFields,
    pageSize: z.coerce.number().int().min(1).max(200).default(10),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.endDate && data.startDate > data.endDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date cannot be before start date.' });
    }
  });

export type ReportExportQuery = z.output<typeof reportExportQuerySchema>;

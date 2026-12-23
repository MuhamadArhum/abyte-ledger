import { z } from 'zod';
import {
  ACCOUNT_TYPE_VALUES,
  ACCOUNT_TYPES,
  BALANCE_FILTERS,
  PAGE_SIZE_OPTIONS,
  PARTY_STATUS_VALUES,
} from '@/constants';
import { isValidDateString } from '@/lib/dates';
import { parseAmountToMinor } from '@/lib/money';

const optionalTrimmed = (max: number, message: string) => z.string().trim().max(max, message).optional();

export const partyFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Party name is required.').max(120, 'Party name must be 120 characters or fewer.'),
    accountType: z.enum(ACCOUNT_TYPE_VALUES, { message: 'Select a valid account type.' }),
    phone: z
      .string()
      .trim()
      .max(30, 'Phone number must be 30 characters or fewer.')
      .regex(/^[0-9+\-().\s]*$/, 'Enter a valid phone number.')
      .optional(),
    email: z.union([z.literal(''), z.email('Enter a valid email address.')]).optional(),
    address: optionalTrimmed(300, 'Address must be 300 characters or fewer.'),
    openingBalance: z.string().trim().max(30, 'Opening balance is too long.').optional(),
    openingBalanceType: z.enum(['DEBIT', 'CREDIT'], { message: 'Select Debit or Credit.' }),
    openingBalanceDate: z.string().trim().optional(),
    notes: optionalTrimmed(1000, 'Notes must be 1000 characters or fewer.'),
    status: z.enum(PARTY_STATUS_VALUES, { message: 'Select a valid status.' }),
  })
  .superRefine((data, ctx) => {
    const rawBalance = data.openingBalance?.trim() ? data.openingBalance.trim() : '0';
    const parsed = parseAmountToMinor(rawBalance, { allowZero: true });
    const dateStr = data.openingBalanceDate?.trim() ?? '';
    if (!parsed.ok) {
      ctx.addIssue({ code: 'custom', path: ['openingBalance'], message: parsed.error });
    } else if (parsed.value > 0n) {
      if (!dateStr) {
        ctx.addIssue({
          code: 'custom',
          path: ['openingBalanceDate'],
          message: 'Opening balance date is required for a non-zero opening balance.',
        });
      } else if (!isValidDateString(dateStr)) {
        ctx.addIssue({ code: 'custom', path: ['openingBalanceDate'], message: 'Enter a valid opening balance date.' });
      }
    } else if (dateStr && !isValidDateString(dateStr)) {
      ctx.addIssue({ code: 'custom', path: ['openingBalanceDate'], message: 'Enter a valid opening balance date.' });
    }
  });

export type PartyFormInput = z.input<typeof partyFormSchema>;
export type PartyFormValues = z.output<typeof partyFormSchema>;

/** Convert validated party form values into DB-ready values (minor units). */
export function partyFormToRecord(values: PartyFormValues) {
  const rawBalance = values.openingBalance?.trim() ? values.openingBalance.trim() : '0';
  const parsed = parseAmountToMinor(rawBalance, { allowZero: true });
  // Schema validation guarantees this, but keep a defensive check.
  if (!parsed.ok) throw new Error(parsed.error);
  const hasOpening = parsed.value > 0n;
  return {
    name: values.name.trim(),
    accountType: values.accountType,
    phone: values.phone?.trim() || null,
    email: values.email?.trim() || null,
    address: values.address?.trim() || null,
    openingBalanceMinor: parsed.value,
    openingBalanceType: values.openingBalanceType,
    openingBalanceDate: hasOpening ? (values.openingBalanceDate ?? '').trim() || null : null,
    notes: values.notes?.trim() || null,
    status: values.status,
  };
}

export const partyListQuerySchema = z.object({
  q: z.string().trim().max(100).catch('').default(''),
  accountType: z
    .enum(['ALL', ...ACCOUNT_TYPE_VALUES])
    .catch('ALL')
    .default('ALL'),
  status: z
    .enum(['ALL', ...PARTY_STATUS_VALUES])
    .catch('ALL')
    .default('ALL'),
  balance: z
    .enum(BALANCE_FILTERS.map((b) => b.value) as ['ALL', 'RECEIVABLE', 'PAYABLE', 'SETTLED'])
    .catch('ALL')
    .default('ALL'),
  sortBy: z
    .enum(['partyCode', 'name', 'accountType', 'phone', 'totalDebit', 'totalCredit', 'balance', 'status', 'createdAt'])
    .catch('partyCode')
    .default('partyCode'),
  sortDir: z.enum(['asc', 'desc']).catch('asc').default('asc'),
  page: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((v) => (PAGE_SIZE_OPTIONS as readonly number[]).includes(v))
    .catch(10)
    .default(10),
});

export type PartyListQuery = z.output<typeof partyListQuerySchema>;

export const partyOptionsQuerySchema = z.object({
  q: z.string().trim().max(100).catch('').default(''),
  includeArchived: z.enum(['0', '1']).catch('0').default('0'),
  limit: z.coerce.number().int().min(1).max(100).catch(30).default(30),
});

export const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES;

import { z } from 'zod';
import { PAYMENT_METHOD_VALUES, TRANSACTION_TYPE_VALUES } from '@/constants';
import { isValidDateString } from '@/lib/dates';
import { parseAmountToMinor } from '@/lib/money';

const transactionBaseFields = {
  transactionDate: z
    .string()
    .trim()
    .min(1, 'Transaction date is required.')
    .refine((v) => isValidDateString(v), { message: 'Enter a valid transaction date.' }),
  partyId: z.string().trim().min(1, 'Select a party.'),
  transactionType: z.enum(TRANSACTION_TYPE_VALUES, { message: 'Select Debit or Credit.' }),
  amount: z.string().trim().max(30, 'Amount is too long.'),
  narration: z.string().trim().max(500).optional(),
  description: z
    .string()
    .trim()
    .min(1, 'Details are required.')
    .max(500, 'Description must be 500 characters or fewer.'),
  referenceNumber: z.string().trim().max(100, 'Reference number must be 100 characters or fewer.').optional(),
  paymentMethod: z
    .union([z.literal(''), z.enum(PAYMENT_METHOD_VALUES, { message: 'Select a valid payment method.' })])
    .optional(),
  notes: z.string().trim().max(1000, 'Notes must be 1000 characters or fewer.').optional(),
};

function checkAmount(data: { amount?: string }, ctx: z.RefinementCtx) {
  const parsed = parseAmountToMinor(data.amount ?? '');
  if (!parsed.ok) {
    ctx.addIssue({ code: 'custom', path: ['amount'], message: parsed.error });
  }
}

export const transactionFormSchema = z
  .object({
    ...transactionBaseFields,
    idempotencyKey: z
      .string()
      .min(8, 'Invalid idempotency key.')
      .max(100, 'Invalid idempotency key.')
      .regex(/^[A-Za-z0-9_-]+$/, 'Invalid idempotency key.'),
  })
  .superRefine(checkAmount);

export const transactionUpdateSchema = z.object(transactionBaseFields).superRefine(checkAmount);

export type TransactionFormInput = z.input<typeof transactionFormSchema>;
export type TransactionFormValues = z.output<typeof transactionFormSchema>;
export type TransactionUpdateValues = z.output<typeof transactionUpdateSchema>;

function toRecordFields(values: TransactionUpdateValues) {
  const parsed = parseAmountToMinor(values.amount);
  if (!parsed.ok) throw new Error(parsed.error);
  return {
    transactionDate: values.transactionDate,
    partyId: values.partyId,
    transactionType: values.transactionType,
    amountMinor: parsed.value,
    description: values.description.trim(),
    narration: values.narration?.trim() || null,
    referenceNumber: values.referenceNumber?.trim() || null,
    paymentMethod: values.paymentMethod ? values.paymentMethod : null,
    notes: values.notes?.trim() || null,
  };
}

export function transactionFormToRecord(values: TransactionFormValues) {
  return { ...toRecordFields(values), idempotencyKey: values.idempotencyKey };
}

export function transactionUpdateToRecord(values: TransactionUpdateValues) {
  return toRecordFields(values);
}

export const optionalAmountString = z
  .string()
  .trim()
  .optional()
  .superRefine((value, ctx) => {
    if (value === undefined || value === '') return;
    const parsed = parseAmountToMinor(value, { allowZero: true });
    if (!parsed.ok) ctx.addIssue({ code: 'custom', message: parsed.error });
  });

export const transactionListQuerySchema = z
  .object({
    q: z.string().trim().max(100).catch('').default(''),
    partyId: z.string().trim().max(64).catch('ALL').default('ALL'),
    type: z
      .enum(['ALL', ...TRANSACTION_TYPE_VALUES])
      .catch('ALL')
      .default('ALL'),
    paymentMethod: z
      .enum(['ALL', ...PAYMENT_METHOD_VALUES])
      .catch('ALL')
      .default('ALL'),
    startDate: z.string().trim().optional(),
    endDate: z.string().trim().optional(),
    minAmount: optionalAmountString,
    maxAmount: optionalAmountString,
    view: z.enum(['active', 'deleted', 'all']).catch('active').default('active'),
    sortBy: z
      .enum(['transactionNumber', 'transactionDate', 'partyName', 'amount', 'createdAt', 'paymentMethod'])
      .catch('transactionDate')
      .default('transactionDate'),
    sortDir: z.enum(['asc', 'desc']).catch('desc').default('desc'),
    page: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((v) => [10, 20, 50, 100].includes(v))
      .catch(10)
      .default(10),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && !isValidDateString(data.startDate)) {
      ctx.addIssue({ code: 'custom', path: ['startDate'], message: 'Enter a valid start date.' });
    }
    if (data.endDate && !isValidDateString(data.endDate)) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Enter a valid end date.' });
    }
    if (
      data.startDate &&
      data.endDate &&
      isValidDateString(data.startDate) &&
      isValidDateString(data.endDate) &&
      data.startDate > data.endDate
    ) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date cannot be before start date.' });
    }
    if (data.minAmount && data.maxAmount) {
      const min = parseAmountToMinor(data.minAmount, { allowZero: true });
      const max = parseAmountToMinor(data.maxAmount, { allowZero: true });
      if (min.ok && max.ok && min.value > max.value) {
        ctx.addIssue({
          code: 'custom',
          path: ['maxAmount'],
          message: 'Maximum amount cannot be less than minimum amount.',
        });
      }
    }
  });

export type TransactionListQuery = z.output<typeof transactionListQuerySchema>;

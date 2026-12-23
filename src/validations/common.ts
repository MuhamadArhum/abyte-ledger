import { z } from 'zod';
import { isValidDateString } from '@/lib/dates';

export function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join('.') : '_form';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Optional date-only string (YYYY-MM-DD). Empty string is normalised to undefined. */
export const optionalDateString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || isValidDateString(v), { message: 'Enter a valid date (YYYY-MM-DD).' });

export const requiredDateString = z
  .string({ error: 'Date is required.' })
  .trim()
  .min(1, 'Date is required.')
  .refine((v) => isValidDateString(v), { message: 'Enter a valid date (YYYY-MM-DD).' });

export function firstError(fieldErrors: Record<string, string[]> | undefined, field: string): string | undefined {
  return fieldErrors?.[field]?.[0];
}

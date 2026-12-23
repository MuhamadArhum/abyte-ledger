import { z } from 'zod';
import { DATE_FORMAT_VALUES, THEME_VALUES } from '@/constants';
import { isValidTimeZone } from '@/lib/dates';

export const settingsUpdateSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(1, 'Company name is required.')
    .max(120, 'Company name must be 120 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .max(30, 'Phone number must be 30 characters or fewer.')
    .regex(/^[0-9+\-().\s]*$/, 'Enter a valid phone number.')
    .optional(),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]).optional(),
  address: z.string().trim().max(300, 'Address must be 300 characters or fewer.').optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency code must be 3 letters (e.g. PKR).'),
  currencySymbol: z.string().trim().min(1, 'Currency symbol is required.').max(6, 'Currency symbol is too long.'),
  dateFormat: z.enum(DATE_FORMAT_VALUES, { message: 'Select a valid date format.' }),
  timezone: z
    .string()
    .trim()
    .min(1, 'Time zone is required.')
    .refine((tz) => isValidTimeZone(tz), { message: 'Select a valid time zone.' }),
  financialYearStartMonth: z.coerce
    .number()
    .int('Select a valid month.')
    .min(1, 'Select a valid month.')
    .max(12, 'Select a valid month.'),
  theme: z.enum(THEME_VALUES, { message: 'Select a valid theme.' }),
  confirmCurrencyChange: z.boolean().optional(),
});

export type SettingsUpdateInput = z.input<typeof settingsUpdateSchema>;
export type SettingsUpdateValues = z.output<typeof settingsUpdateSchema>;

export const settingsFormSchema = settingsUpdateSchema;

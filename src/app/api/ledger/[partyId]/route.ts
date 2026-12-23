import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonSuccess, parseQuery, rateLimit, runApi } from '@/lib/api';
import { isValidDateString } from '@/lib/dates';
import { getLedger, LEDGER_PAGE_SIZES } from '@/services/ledger.service';

export const dynamic = 'force-dynamic';

const ledgerQuerySchema = z
  .object({
    startDate: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || isValidDateString(v), { message: 'Enter a valid start date.' }),
    endDate: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || isValidDateString(v), { message: 'Enter a valid end date.' }),
    search: z.string().trim().max(100).catch('').default(''),
    page: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((v) => (LEDGER_PAGE_SIZES as readonly number[]).includes(v))
      .catch(50)
      .default(50),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.endDate && data.startDate > data.endDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date cannot be before start date.' });
    }
  });

async function handleGET(req: NextRequest, ctx: { params: Promise<{ partyId: string }> }) {
  return runApi(async () => {
    rateLimit(req, 'ledger', 300);
    const { partyId } = await ctx.params;
    const query = parseQuery(req, ledgerQuerySchema);
    const ledger = await getLedger({
      partyId,
      startDate: query.startDate,
      endDate: query.endDate,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize,
    });
    return jsonSuccess(ledger);
  });
}

export const GET = privateApi(handleGET);

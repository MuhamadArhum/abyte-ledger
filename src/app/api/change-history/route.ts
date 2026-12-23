import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonSuccess, parseQuery, rateLimit, runApi } from '@/lib/api';
import { listChangeHistory } from '@/services/history.service';

export const dynamic = 'force-dynamic';

const historyQuerySchema = z.object({
  entityType: z.enum(['ALL', 'PARTY', 'TRANSACTION', 'SETTINGS', 'BACKUP']).catch('ALL').default('ALL'),
  page: z.coerce.number().int().min(1).max(100000).catch(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((v) => [10, 20, 50, 100].includes(v))
    .catch(20)
    .default(20),
});

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'change-history', 120);
    const query = parseQuery(req, historyQuerySchema);
    const result = await listChangeHistory(query);
    return jsonSuccess(result);
  });
}

export const GET = privateApi(handleGET);

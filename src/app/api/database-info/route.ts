import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { getDatabaseInfo } from '@/services/backup.service';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'database-info', 120);
    const info = await getDatabaseInfo();
    return jsonSuccess(info);
  });
}

export const GET = privateApi(handleGET);

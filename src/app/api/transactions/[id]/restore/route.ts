import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { restoreTransaction } from '@/services/transaction.service';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'transaction-restore', 60);
    const { id } = await ctx.params;
    const txn = await restoreTransaction(id);
    return jsonSuccess(txn);
  });
}

export const POST = privateApi(handlePOST);

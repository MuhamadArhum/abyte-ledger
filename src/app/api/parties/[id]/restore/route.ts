import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { restoreParty } from '@/services/party.service';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'party-restore', 60);
    const { id } = await ctx.params;
    const party = await restoreParty(id);
    return jsonSuccess(party);
  });
}

export const POST = privateApi(handlePOST);

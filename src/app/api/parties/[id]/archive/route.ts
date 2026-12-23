import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { archiveParty } from '@/services/party.service';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'party-archive', 60);
    const { id } = await ctx.params;
    const party = await archiveParty(id);
    return jsonSuccess(party);
  });
}

export const POST = privateApi(handlePOST);

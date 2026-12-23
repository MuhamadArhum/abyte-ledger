import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, readJsonBody, runApi } from '@/lib/api';
import { notFound } from '@/lib/errors';
import { deleteParty, getParty, updateParty } from '@/services/party.service';
import { partyFormSchema } from '@/validations/party';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function handleGET(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    rateLimit(req, 'party-get', 300);
    const { id } = await ctx.params;
    const party = await getParty(id);
    if (!party) throw notFound('Party not found.');
    return jsonSuccess(party);
  });
}

async function handlePATCH(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'party-update', 60);
    const { id } = await ctx.params;
    const body = await readJsonBody(req, partyFormSchema);
    const party = await updateParty(id, body);
    return jsonSuccess(party);
  });
}

async function handleDELETE(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'party-delete', 30);
    const { id } = await ctx.params;
    await deleteParty(id);
    return jsonSuccess({ deleted: true, id });
  });
}

export const GET = privateApi(handleGET);
export const PATCH = privateApi(handlePATCH);
export const DELETE = privateApi(handleDELETE);

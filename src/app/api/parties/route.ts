import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, parseQuery, rateLimit, readJsonBody, runApi } from '@/lib/api';
import { createParty, listParties } from '@/services/party.service';
import { partyFormSchema, partyListQuerySchema } from '@/validations/party';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'parties-list', 300);
    const query = parseQuery(req, partyListQuerySchema);
    const result = await listParties(query);
    return jsonSuccess(result);
  });
}

async function handlePOST(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'parties-create', 60);
    const body = await readJsonBody(req, partyFormSchema);
    const party = await createParty(body);
    return jsonSuccess(party, { status: 201 });
  });
}

export const GET = privateApi(handleGET);
export const POST = privateApi(handlePOST);

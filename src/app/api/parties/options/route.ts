import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { jsonSuccess, parseQuery, rateLimit, runApi } from '@/lib/api';
import { getPartyOptions } from '@/services/party.service';
import { partyOptionsQuerySchema } from '@/validations/party';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'party-options', 300);
    const query = parseQuery(req, partyOptionsQuerySchema);
    const options = await getPartyOptions({
      q: query.q,
      includeArchived: query.includeArchived === '1',
      limit: query.limit,
    });
    return jsonSuccess(options);
  });
}

export const GET = privateApi(handleGET);

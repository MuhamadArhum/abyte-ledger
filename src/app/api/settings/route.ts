import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, readJsonBody, runApi } from '@/lib/api';
import { getSettings, updateSettings } from '@/services/settings.service';
import { settingsUpdateSchema } from '@/validations/settings';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'settings-get', 200);
    const settings = await getSettings();
    return jsonSuccess(settings);
  });
}

async function handlePATCH(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'settings-update', 30);
    const body = await readJsonBody(req, settingsUpdateSchema);
    const settings = await updateSettings(body);
    return jsonSuccess(settings);
  });
}

export const GET = privateApi(handleGET);
export const PATCH = privateApi(handlePATCH);

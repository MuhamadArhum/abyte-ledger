import { privateApi } from '@/lib/company';
import { MAX_BACKUP_BYTES } from '@/constants';
import type { NextRequest } from 'next/server';
import { readLimited, assertSameOrigin, jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { badRequest } from '@/lib/errors';
import { assertBackupSize, restoreJsonBackup } from '@/services/backup.service';

export const dynamic = 'force-dynamic';

async function handlePOST(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'backup-restore', 5, 60_000);
    const contentType = (req.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('application/json')) {
      throw badRequest('Send the backup file as JSON.');
    }
    const text = (await readLimited(req, MAX_BACKUP_BYTES)).toString('utf8');
    assertBackupSize(text);
    if (!text.trim()) throw badRequest('The backup file is empty.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw badRequest('The backup file is not valid JSON.');
    }
    const summary = await restoreJsonBackup(parsed);
    return jsonSuccess(summary);
  });
}

export const POST = privateApi(handlePOST);

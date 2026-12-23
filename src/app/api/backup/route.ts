import { privateApi } from '@/lib/company';
import fs from 'node:fs';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, rateLimit, runApi } from '@/lib/api';
import { badRequest } from '@/lib/errors';
import { buildJsonBackup, createDatabaseSnapshot } from '@/services/backup.service';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'backup-download', 20);
    const type = req.nextUrl.searchParams.get('type') ?? 'json';
    if (type === 'db') {
      const snapshot = await createDatabaseSnapshot();
      try {
        const buffer = fs.readFileSync(snapshot.filePath);
        return new NextResponse(new Uint8Array(buffer), {
          status: 200,
          headers: {
            'Content-Type': snapshot.contentType,
            'Content-Disposition': `attachment; filename="${snapshot.filename}"`,
            'Content-Length': String(buffer.length),
            'Cache-Control': 'no-store',
          },
        });
      } finally {
        try {
          fs.rmSync(snapshot.filePath, { force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
    if (type !== 'json') {
      throw badRequest('Unsupported backup type. Use "json" or "db".');
    }
    const { backup, filename } = await buildJsonBackup();
    const body = JSON.stringify(backup, null, 2);
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  });
}

export const GET = privateApi(handleGET);

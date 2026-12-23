import { NextResponse } from 'next/server';
import { runApi } from '@/lib/api';
import { companyScope, prisma } from '@/lib/prisma';
import { readPragmas } from '@/lib/sqlite';

export const dynamic = 'force-dynamic';

export async function GET() {
  return companyScope.run('original', () =>
    runApi(async () => {
      await prisma.$queryRawUnsafe('SELECT 1');
      const pragmas = await readPragmas(prisma);
      return NextResponse.json({
        success: true,
        data: {
          status: 'ok',
          database: 'connected',
          journalMode: pragmas.journalMode,
          foreignKeys: pragmas.foreignKeys,
          time: new Date().toISOString(),
        },
      });
    }),
  );
}

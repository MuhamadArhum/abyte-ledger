import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { jsonSuccess, parseQuery, rateLimit, runApi } from '@/lib/api';
import { badRequest } from '@/lib/errors';
import { buildReport } from '@/services/report.service';
import { REPORT_TYPES, reportParamsSchema, reportTypeSchema, type ReportType } from '@/validations/report';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest, ctx: { params: Promise<{ type: string }> }) {
  return runApi(async () => {
    rateLimit(req, 'reports', 120);
    const { type } = await ctx.params;
    const parsedType = reportTypeSchema.safeParse(type);
    if (!parsedType.success) {
      throw badRequest(
        `Unknown report type. Supported reports: ${REPORT_TYPES.join(', ')}.`,
        undefined,
        'UNKNOWN_REPORT',
      );
    }
    const params = parseQuery(req, reportParamsSchema);
    const report = await buildReport(parsedType.data as ReportType, params, { paginate: true });
    return jsonSuccess(report);
  });
}

export const GET = privateApi(handleGET);

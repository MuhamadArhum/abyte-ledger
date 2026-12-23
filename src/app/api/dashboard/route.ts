import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { getTodayInTimeZone } from '@/lib/dates';
import { resolveDateRangeInput } from '@/lib/report-range';
import { getDashboard } from '@/services/dashboard.service';
import { getSettingsRecord } from '@/services/settings.service';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'dashboard', 300);
    const sp = req.nextUrl.searchParams;
    const settings = await getSettingsRecord();
    const today = getTodayInTimeZone(settings.timezone);
    const range = resolveDateRangeInput(
      { preset: sp.get('preset'), startDate: sp.get('startDate'), endDate: sp.get('endDate') },
      today,
      settings.financialYearStartMonth,
    );
    const data = await getDashboard({ startDate: range.startDate, endDate: range.endDate });
    return jsonSuccess({
      ...data,
      range: { ...data.range, preset: range.preset, label: `${range.startDate} → ${range.endDate}` },
    });
  });
}

export const GET = privateApi(handleGET);

import { privateApi } from '@/lib/company';
import { NextResponse, type NextRequest } from 'next/server';
import { jsonFailure, parseQuery, rateLimit, assertSameOrigin } from '@/lib/api';
import { getSettingsRecord } from '@/services/settings.service';
import { buildReport } from '@/services/report.service';
import { reportExportQuerySchema } from '@/validations/report';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  try {
    assertSameOrigin(req);
    rateLimit(req, 'reports-export', 30);
    // `page` is not part of the export schema; exports always include every matching record.
    const query = parseQuery(req, reportExportQuerySchema);
    const report = await buildReport(
      query.type,
      {
        q: query.q,
        minAmount: query.minAmount,
        maxAmount: query.maxAmount,
        startDate: query.startDate,
        endDate: query.endDate,
        partyId: query.partyId,
        accountType: query.accountType,
        transactionType: query.transactionType,
        paymentMethod: query.paymentMethod,
        balanceType: query.balanceType,
        partyStatus: query.partyStatus,
        page: 1,
        pageSize: query.pageSize,
      },
      { paginate: false },
    );
    const settings = await getSettingsRecord();
    const company = {
      companyName: settings.companyName,
      companyLogo: settings.companyLogo,
      phone: settings.phone,
      email: settings.email,
      address: settings.address,
      currency: settings.currency,
      currencySymbol: settings.currencySymbol,
      timezone: settings.timezone,
      dateFormat: settings.dateFormat,
    };

    // Lazy-load heavy export libraries only when an export is requested.
    const { buildExcelReport, buildPdfReport } = await import('@/lib/export/report-export');

    const safeBase = report.fileBaseName.replace(/[^A-Za-z0-9._-]/g, '-');
    if (query.format === 'xlsx') {
      const buffer = await buildExcelReport(report, company);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${safeBase}.xlsx"`,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'no-store',
        },
      });
    }
    const buffer = await buildPdfReport(report, company);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeBase}.pdf"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return jsonFailure(error);
  }
}

export const GET = privateApi(handleGET);

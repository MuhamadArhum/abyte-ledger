import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CalendarRange, Clock3 } from 'lucide-react';
import { APP_NAME, DEVELOPER_NAME, TAGLINE } from '@/constants';
import { formatDateTime } from '@/lib/dates';
import { firstParam, resolvePageParams, toParamRecord, type RawSearchParams } from '@/lib/search-params';
import { cn, parseBooleanParam } from '@/lib/utils';
import { buildReport } from '@/services/report.service';
import { getSettingsRecord } from '@/services/settings.service';
import { REPORT_META, REPORT_TYPES, reportParamsSchema, type ReportType } from '@/validations/report';
import { Button } from '@/components/ui/button';
import { PrintControls } from '@/components/shared/print-button';
import { buildUrl } from '@/components/shared/pagination';
import type { ReportResult } from '@/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Print Report' };

function resolveType(raw: string | undefined): ReportType {
  return (REPORT_TYPES as readonly string[]).includes(raw ?? '') ? (raw as ReportType) : 'transactions';
}

function alignClass(align: 'left' | 'right' | 'center' | undefined): string {
  if (align === 'right') return 'text-right tabular-nums whitespace-nowrap';
  if (align === 'center') return 'text-center whitespace-nowrap';
  return 'text-left';
}

async function PrintReportPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const raw = toParamRecord(sp);
  const type = resolveType(firstParam(sp, 'type'));
  const params = await resolvePageParams(sp, reportParamsSchema);
  const settings = await getSettingsRecord();
  const autoPrint = parseBooleanParam(firstParam(sp, 'autoprint'));

  let report: ReportResult | null = null;
  let error: string | null = null;
  if (type === 'party-ledger' && !params.partyId) {
    error =
      'No party was selected for the Party Ledger report. Return to Reports, choose a party and generate the report again.';
  } else {
    try {
      report = await buildReport(type, params, { paginate: false });
    } catch (e) {
      error = e instanceof Error ? e.message : 'The report could not be generated.';
    }
  }

  const backParams: Record<string, string | undefined> = { type };
  const allValueKeys = ['accountType', 'transactionType', 'paymentMethod', 'balanceType', 'partyStatus'];
  for (const key of ['startDate', 'endDate', 'partyId', ...allValueKeys, 'pageSize']) {
    const value = raw[key];
    if (!value) continue;
    if (allValueKeys.includes(key) && value === 'ALL') continue;
    backParams[key] = value;
  }
  const backHref = buildUrl('/reports', backParams);
  const generatedLabel = report ? formatDateTime(report.generatedAt, settings.timezone, settings.dateFormat) : '';

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`@page { size: A4 ${report?.orientation ?? 'landscape'}; margin: 10mm; }`}</style>

      <div className="print-hide sticky top-0 z-20 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={backHref}>
                <ArrowLeft className="size-4" /> Back to Reports
              </Link>
            </Button>
            <span className="text-sm font-semibold">{report ? report.title : 'Print Report'}</span>
          </div>
          <div className="flex items-center gap-2">
            {autoPrint && <span className="text-xs text-muted-foreground">Opening the print dialog…</span>}
            <PrintControls autoPrint={autoPrint} label="Print Report" />
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-auto max-w-xl p-6">
          <div className="rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <AlertTriangle className="mx-auto size-8 text-rose-600" />
            <h1 className="mt-3 text-lg font-semibold text-slate-900">Report could not be generated</h1>
            <p className="mt-1 text-sm text-slate-600">{error}</p>
            <Button asChild className="mt-4">
              <Link href={backHref}>Back to Reports</Link>
            </Button>
          </div>
        </div>
      )}

      {report && (
        <div className="mx-auto max-w-[1400px] p-4 print:max-w-none print:p-0">
          <div className="print-area mx-auto rounded-xl border bg-white p-6 text-slate-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
              <div className="flex items-start gap-3">
                {settings.companyLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={settings.companyLogo}
                    alt={`${settings.companyName} logo`}
                    className="max-h-16 max-w-[140px] object-contain"
                  />
                ) : null}
                <div>
                  <h1 className="text-xl font-bold tracking-tight">{settings.companyName}</h1>
                  <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                    {settings.address && <p>{settings.address}</p>}
                    {settings.phone && <p>Phone: {settings.phone}</p>}
                    {settings.email && <p>Email: {settings.email}</p>}
                  </div>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
                  {REPORT_META[report.type].orientation === 'landscape' ? 'Landscape Report' : 'Portrait Report'}
                </p>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight">{report.title}</h2>
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 sm:justify-end">
                  <CalendarRange className="size-3.5" /> {report.dateRangeLabel}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 sm:justify-end">
                  <Clock3 className="size-3.5" /> Generated: {generatedLabel}
                </p>
              </div>
            </header>

            <section className="flex flex-wrap gap-1.5 border-b border-slate-200 py-3 text-[11px] text-slate-600">
              {report.filterSummary.map((item, index) => (
                <span key={`${item}-${index}`} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                  {item}
                </span>
              ))}
            </section>

            <section className="grid grid-cols-2 gap-3 border-b border-slate-200 py-4 sm:grid-cols-3 lg:grid-cols-5">
              {report.summary.map((item) => (
                <div key={item.label} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</p>
                  <p className="mt-0.5 break-words text-sm font-bold tabular-nums text-slate-900">{item.value}</p>
                </div>
              ))}
            </section>

            {report.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">{report.emptyMessage}</p>
            ) : (
              <div className="mt-4 overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      {report.columns.map((col) => (
                        <th
                          key={col.key}
                          className={cn(
                            'border border-slate-300 px-2 py-1.5 font-semibold text-slate-800',
                            alignClass(col.align),
                          )}
                        >
                          {col.header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className={cn(
                          row.kind === 'opening' && 'bg-slate-50 italic',
                          row.kind === 'section' && 'bg-slate-100 font-semibold',
                        )}
                      >
                        {row.cells.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className={cn(
                              'border border-slate-300 px-2 py-1.5 align-top text-slate-900',
                              alignClass(cell.align ?? report.columns[cellIndex]?.align),
                              row.kind === 'opening' && 'text-slate-600',
                            )}
                          >
                            {cell.text || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {report.totals.length > 0 && (
                    <tfoot>
                      {report.totals.map((row, rowIndex) => (
                        <tr key={`total-${rowIndex}`} className="bg-slate-100 font-bold">
                          {row.cells.map((cell, cellIndex) => (
                            <td
                              key={cellIndex}
                              className={cn(
                                'border border-slate-300 px-2 py-1.5 text-slate-900',
                                alignClass(cell.align ?? report.columns[cellIndex]?.align),
                              )}
                            >
                              {cell.text}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {report.notes.length > 0 && (
              <section className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-[11px] font-semibold text-slate-700">Notes</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[10px] leading-relaxed text-slate-600">
                  {report.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              </section>
            )}

            <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
              <span>
                {APP_NAME} · Report generated on {generatedLabel} ({settings.timezone})
              </span>
              <span>
                Developed by {DEVELOPER_NAME} — {TAGLINE}
              </span>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

export default privatePage(PrintReportPage);

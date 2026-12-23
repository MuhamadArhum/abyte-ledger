import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  BookOpen,
  CalendarRange,
  Clock3,
  FileBarChart2,
  FileDown,
  FileSpreadsheet,
  Info,
  Printer,
  Table2,
} from 'lucide-react';
import { formatDateTime, getTodayInTimeZone } from '@/lib/dates';
import { firstParam, resolvePageParams, type RawSearchParams } from '@/lib/search-params';
import { cn } from '@/lib/utils';
import { buildReport } from '@/services/report.service';
import { getParty } from '@/services/party.service';
import { getSettingsRecord } from '@/services/settings.service';
import { REPORT_META, REPORT_TYPES, reportParamsSchema, type ReportType } from '@/validations/report';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { Pagination, buildUrl } from '@/components/shared/pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { reportsFilterParams, type ReportFilterValues } from '@/features/reports/params';
import { ReportsFilter } from '@/features/reports/reports-filter';
import type { PartyOptionDTO, ReportResult } from '@/types';

export const metadata: Metadata = { title: 'Reports' };

function resolveType(raw: string | undefined): ReportType {
  return (REPORT_TYPES as readonly string[]).includes(raw ?? '') ? (raw as ReportType) : 'transactions';
}

function alignClass(align: 'left' | 'right' | 'center' | undefined): string {
  if (align === 'right') return 'text-right tabular-nums whitespace-nowrap';
  if (align === 'center') return 'text-center whitespace-nowrap';
  return 'text-left';
}

async function ReportsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const type = resolveType(firstParam(sp, 'type'));
  const params = await resolvePageParams(sp, reportParamsSchema);
  const settings = await getSettingsRecord();
  const today = getTodayInTimeZone(settings.timezone);

  const values: ReportFilterValues = {
    startDate: params.startDate ?? '',
    endDate: params.endDate ?? '',
    partyId: params.partyId ?? '',
    accountType: params.accountType,
    transactionType: params.transactionType,
    paymentMethod: params.paymentMethod,
    balanceType: params.balanceType,
    partyStatus: params.partyStatus,
    pageSize: params.pageSize,
  };

  let initialParty: PartyOptionDTO | null = null;
  if (params.partyId) {
    const party = await getParty(params.partyId);
    if (party) {
      initialParty = {
        id: party.id,
        partyCode: party.partyCode,
        name: party.name,
        accountType: party.accountType,
        status: party.status,
        balanceMinor: party.balanceMinor,
        balanceKind: party.balanceKind,
      };
    }
  }

  const missingPartyForLedger = type === 'party-ledger' && !params.partyId;
  let report: ReportResult | null = null;
  let reportError: string | null = null;
  if (!missingPartyForLedger) {
    try {
      report = await buildReport(type, params);
    } catch (error) {
      reportError =
        error instanceof Error ? error.message : 'The report could not be generated with the selected filters.';
    }
  }

  const filterParams = reportsFilterParams(values);
  const pdfHref = report ? buildUrl('/api/reports/export', { type, format: 'pdf', ...filterParams }) : null;
  const excelHref = report ? buildUrl('/api/reports/export', { type, format: 'xlsx', ...filterParams }) : null;
  const printHref = report ? buildUrl('/print/reports', { type, ...filterParams, autoprint: 1 }) : null;
  const generatedLabel = report ? formatDateTime(report.generatedAt, settings.timezone, settings.dateFormat) : '';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        description="Generate, preview, export (PDF / Excel) and print any of the 13 ledger reports. Every figure is calculated live from valid transactions using the centralized accounting engine."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/ledger">
              <BookOpen className="size-4" /> Party Ledger
            </Link>
          </Button>
        }
      />

      <ReportsFilter
        type={type}
        values={values}
        initialParty={initialParty}
        today={today}
        financialYearStartMonth={settings.financialYearStartMonth}
      />

      {reportError && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Could not generate report</AlertTitle>
          <AlertDescription>{reportError}</AlertDescription>
        </Alert>
      )}

      {missingPartyForLedger && (
        <EmptyState
          icon={FileBarChart2}
          title="Select a party for the Party Ledger report"
          description="Choose a party in the filter above and click Generate Report, or open the dedicated Party Ledger screen to pick a party and date range."
          action={
            <Button asChild>
              <Link href="/ledger">Open Party Ledger</Link>
            </Button>
          }
        />
      )}

      {report && (
        <Card className="shadow-none">
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Table2 className="size-5 text-primary" /> {report.title}
                  </CardTitle>
                  <Badge variant="secondary" className="text-[10px]">
                    {REPORT_META[type].orientation === 'landscape' ? 'Landscape' : 'Portrait'}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{report.subtitle}</p>
                <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <CalendarRange className="size-3.5 text-primary" /> {report.dateRangeLabel}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {report.filterSummary.map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="rounded-md border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pdfHref && (
                  <Button asChild variant="outline" size="sm" className="h-8">
                    <a href={pdfHref} download>
                      <FileDown className="size-3.5" /> Export PDF
                    </a>
                  </Button>
                )}
                {excelHref && (
                  <Button asChild variant="outline" size="sm" className="h-8">
                    <a href={excelHref} download>
                      <FileSpreadsheet className="size-3.5" /> Export Excel
                    </a>
                  </Button>
                )}
                {printHref && (
                  <Button asChild variant="outline" size="sm" className="h-8">
                    <a href={printHref} target="_blank" rel="noopener noreferrer">
                      <Printer className="size-3.5" /> Print
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {report.summary.map((item) => (
                <div key={item.label} className="rounded-xl border bg-muted/20 px-3 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {item.label}
                  </p>
                  <p className="mt-1 break-words text-sm font-bold tabular-nums text-foreground">{item.value}</p>
                </div>
              ))}
            </div>

            {report.rows.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="No data for this report" description={report.emptyMessage} />
            ) : (
              <div data-slot="table-container" className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {report.columns.map((col) => (
                        <TableHead key={col.key} className={cn('whitespace-nowrap text-xs', alignClass(col.align))}>
                          {col.header}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.rows.map((row, rowIndex) => (
                      <TableRow
                        key={rowIndex}
                        className={cn(
                          row.kind === 'opening' && 'bg-muted/30 italic',
                          row.kind === 'section' && 'bg-muted/50 font-semibold',
                        )}
                      >
                        {row.cells.map((cell, cellIndex) => (
                          <TableCell
                            key={cellIndex}
                            className={cn(
                              'text-sm',
                              alignClass(cell.align ?? report.columns[cellIndex]?.align),
                              cell.numericType && 'font-medium tabular-nums',
                              row.kind === 'opening' && 'text-muted-foreground',
                            )}
                          >
                            {cell.text || '—'}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                  {report.totals.length > 0 && (
                    <TableFooter>
                      {report.totals.map((row, rowIndex) => (
                        <TableRow key={`total-${rowIndex}`} className="bg-muted/60 font-semibold hover:bg-muted/60">
                          {row.cells.map((cell, cellIndex) => (
                            <TableCell
                              key={cellIndex}
                              className={cn(
                                'whitespace-nowrap text-sm font-semibold tabular-nums',
                                alignClass(cell.align ?? report.columns[cellIndex]?.align),
                              )}
                            >
                              {cell.text}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableFooter>
                  )}
                </Table>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="size-3.5" /> Generated: {generatedLabel}
              </span>
              <span>
                Showing page {report.pagination.page} of {report.pagination.totalPages} · {report.pagination.totalRows}{' '}
                {report.pagination.totalRows === 1 ? 'row' : 'rows'} total
              </span>
              <span>
                Totals and summary cover all matching records, not only this page. Exports always include every record.
              </span>
            </div>

            {report.notes.length > 0 && (
              <div className="rounded-lg border bg-muted/20 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Info className="size-3.5 text-primary" /> Report Notes
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-muted-foreground">
                  {report.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {report && report.pagination.totalRows > 0 && (
        <Pagination
          basePath="/reports"
          params={{ type, ...filterParams }}
          page={report.pagination.page}
          totalPages={report.pagination.totalPages}
          total={report.pagination.totalRows}
          pageSize={report.pagination.pageSize}
        />
      )}
    </div>
  );
}

export default privatePage(ReportsPage);

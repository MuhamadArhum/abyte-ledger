'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Play, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { ACCOUNT_TYPES, BALANCE_FILTERS, PAYMENT_METHODS, PARTY_STATUSES, TRANSACTION_TYPES } from '@/constants';
import { resolvePresetRange } from '@/lib/dates';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PartyCombobox } from '@/components/shared/party-combobox';
import { buildUrl } from '@/components/shared/pagination';
import { REPORT_META, type ReportParams, type ReportType } from '@/validations/report';
import type { PartyOptionDTO } from '@/types';

const PAGE_SIZES = [10, 20, 25, 50, 100] as const;

const TYPE_GROUPS: Array<{ label: string; types: ReportType[] }> = [
  { label: 'Party Reports', types: ['party-ledger', 'parties', 'receivables', 'payables', 'settled', 'outstanding'] },
  { label: 'Transaction Reports', types: ['transactions', 'debit', 'credit', 'daily', 'monthly', 'yearly', 'custom'] },
];

import { reportsFilterParams, type ReportFilterValues } from './params';
export function ReportsFilter({
  type,
  values,
  initialParty,
  today,
  financialYearStartMonth,
}: {
  type: ReportType;
  values: ReportFilterValues;
  initialParty: PartyOptionDTO | null;
  today: string;
  financialYearStartMonth: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [party, setParty] = useState<PartyOptionDTO | null>(initialParty);
  const [startDate, setStartDate] = useState(values.startDate);
  const [endDate, setEndDate] = useState(values.endDate);
  const [accountType, setAccountType] = useState(values.accountType);
  const [transactionType, setTransactionType] = useState(values.transactionType);
  const [paymentMethod, setPaymentMethod] = useState(values.paymentMethod);
  const [balanceType, setBalanceType] = useState(values.balanceType);
  const [partyStatus, setPartyStatus] = useState(values.partyStatus);
  const [pageSize, setPageSize] = useState(String(values.pageSize));

  // Re-sync local state when the URL filters change (apply / reset / navigation).
  useEffect(() => {
    setParty(initialParty);
    setStartDate(values.startDate);
    setEndDate(values.endDate);
    setAccountType(values.accountType);
    setTransactionType(values.transactionType);
    setPaymentMethod(values.paymentMethod);
    setBalanceType(values.balanceType);
    setPartyStatus(values.partyStatus);
    setPageSize(String(values.pageSize));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    values.startDate,
    values.endDate,
    values.partyId,
    values.accountType,
    values.transactionType,
    values.paymentMethod,
    values.balanceType,
    values.partyStatus,
    values.pageSize,
  ]);

  const currentValues = (): ReportFilterValues => ({
    startDate,
    endDate,
    partyId: party?.id ?? '',
    accountType,
    transactionType,
    paymentMethod,
    balanceType,
    partyStatus,
    pageSize: Number(pageSize),
  });

  const go = (targetType: ReportType, vals: ReportFilterValues) => {
    const url = buildUrl('/reports', { type: targetType, ...reportsFilterParams(vals) });
    startTransition(() => router.push(url));
  };

  const apply = () => {
    if (startDate && endDate && startDate > endDate) {
      toast.error('End date cannot be before start date.');
      return;
    }
    if (type === 'party-ledger' && !party) {
      toast.error('Select a party to generate the Party Ledger report.');
      return;
    }
    go(type, currentValues());
  };

  const reset = () => {
    setParty(null);
    setStartDate('');
    setEndDate('');
    setAccountType('ALL');
    setTransactionType('ALL');
    setPaymentMethod('ALL');
    setBalanceType('ALL');
    setPartyStatus('ALL');
    setPageSize('10');
    go(type, {
      startDate: '',
      endDate: '',
      partyId: '',
      accountType: 'ALL',
      transactionType: 'ALL',
      paymentMethod: 'ALL',
      balanceType: 'ALL',
      partyStatus: 'ALL',
      pageSize: 10,
    });
  };

  const changeType = (next: ReportType) => {
    if (next === type) return;
    go(next, currentValues());
  };

  const setRange = (preset: 'this_month' | 'last_month' | 'this_year') => {
    const r = resolvePresetRange(preset, today, financialYearStartMonth);
    setStartDate(r.startDate);
    setEndDate(r.endDate);
  };

  const meta = REPORT_META[type];
  const needsParty = type === 'party-ledger';
  const isPeriodic = type === 'monthly' || type === 'yearly';
  const isTransactionReport = ['transactions', 'debit', 'credit', 'daily', 'monthly', 'yearly', 'custom'].includes(
    type,
  );
  const isTransactionOnly =
    type === 'debit' ||
    type === 'credit' ||
    type === 'transactions' ||
    type === 'daily' ||
    type === 'monthly' ||
    type === 'yearly' ||
    type === 'custom';

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Report Filters</CardTitle>
        <CardDescription>{meta.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,360px)_1fr]">
          <div className="space-y-1.5">
            <Label
              htmlFor="report-type"
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Report Type
            </Label>
            <Select value={type} onValueChange={(v) => changeType(v as ReportType)}>
              <SelectTrigger id="report-type" className="h-9 w-full" disabled={pending}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPE_GROUPS.map((group) => (
                  <div key={group.label}>
                    <p className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {group.label}
                    </p>
                    {group.types.map((t) => (
                      <SelectItem key={t} value={t}>
                        {REPORT_META[t].title}
                      </SelectItem>
                    ))}
                  </div>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Party {needsParty && <span className="text-destructive">*</span>}
            </Label>
            <PartyCombobox
              value={party?.id ?? ''}
              selected={party}
              includeArchived
              clearable
              placeholder={needsParty ? 'Select a party (required)…' : 'All parties'}
              onChange={setParty}
              disabled={pending}
              invalid={needsParty && !party}
            />
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="report-start" className="text-xs">
                  Start Date
                </Label>
                <Input
                  id="report-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-8 w-40 bg-background"
                  disabled={pending}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="report-end" className="text-xs">
                  End Date
                </Label>
                <Input
                  id="report-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-8 w-40 bg-background"
                  disabled={pending}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => setRange('this_month')}
                  disabled={pending}
                >
                  This Month
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => setRange('last_month')}
                  disabled={pending}
                >
                  Last Month
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => setRange('this_year')}
                  disabled={pending}
                >
                  This FY
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                  }}
                  disabled={pending}
                >
                  All Dates
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="report-page-size" className="text-xs whitespace-nowrap">
                Rows per page
              </Label>
              <Select value={pageSize} onValueChange={setPageSize} disabled={pending}>
                <SelectTrigger id="report-page-size" className="h-8 w-[76px] bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZES.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Leave dates empty for “All Dates”. For balance reports, closing balances are calculated as of the end date
            (or today when no end date is selected). “This FY” uses the financial year start month from Settings.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Account Type</Label>
            <Select
              value={accountType}
              onValueChange={(v) => setAccountType(v as ReportParams['accountType'])}
              disabled={pending}
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by account type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Account Types</SelectItem>
                {ACCOUNT_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Transaction Type</Label>
            <Select
              value={transactionType}
              onValueChange={(v) => setTransactionType(v as ReportParams['transactionType'])}
              disabled={
                pending ||
                !isTransactionReport ||
                isPeriodic ||
                type === 'debit' ||
                type === 'credit' ||
                type === 'party-ledger'
              }
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by transaction type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Types</SelectItem>
                {TRANSACTION_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Payment Method</Label>
            <Select
              value={paymentMethod}
              onValueChange={(v) => setPaymentMethod(v as ReportParams['paymentMethod'])}
              disabled={pending || !isTransactionOnly || isPeriodic}
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by payment method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Methods</SelectItem>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Balance Type</Label>
            <Select
              value={balanceType}
              onValueChange={(v) => setBalanceType(v as ReportParams['balanceType'])}
              disabled={pending || isTransactionReport || type === 'party-ledger'}
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by balance type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BALANCE_FILTERS.map((b) => (
                  <SelectItem key={b.value} value={b.value}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Party Status</Label>
            <Select
              value={partyStatus}
              onValueChange={(v) => setPartyStatus(v as ReportParams['partyStatus'])}
              disabled={pending}
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by party status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {PARTY_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-[11px] text-muted-foreground">
            Filters marked unavailable for the current report type are disabled because they do not apply.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
            <Button type="button" variant="outline" size="sm" onClick={reset} disabled={pending}>
              <RotateCcw className="size-3.5" /> Reset
            </Button>
            <Button type="button" size="sm" onClick={apply} disabled={pending}>
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              Generate Report
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

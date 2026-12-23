import { entryFilter } from './entry-filter';
import {
  ACCOUNT_TYPES,
  BALANCE_FILTERS,
  PAYMENT_METHODS,
  TRANSACTION_TYPES,
  PARTY_STATUSES,
  labelFor,
} from '@/constants';
import { classifyBalance } from '@/lib/accounting';
import {
  describeRange,
  endOfMonth,
  formatDateString,
  getTodayInTimeZone,
  listMonthKeys,
  monthKey,
  monthLabel,
  startOfMonth,
  formatDateTime,
} from '@/lib/dates';
import { badRequest } from '@/lib/errors';
import { formatMinor, isSafeExcelNumber, minorToNumber } from '@/lib/money';
import { prisma } from '@/lib/prisma';
import type { ReportCell, ReportColumn, ReportResult, ReportRow, ReportSummaryItem } from '@/types';
import { REPORT_META, type ReportParams, type ReportType } from '@/validations/report';
import { computePartyFinancials, type PartyFinancials } from '@/services/accounting.service';
import { computePartyLedger, toLedgerPartyDTO } from '@/services/ledger.service';
import { getSettingsRecord } from '@/services/settings.service';
import type { Prisma, Transaction, Party } from '@/generated/prisma/client';

const PARTY_SELECT = { id: true, partyCode: true, name: true, status: true } as const;

type TxnWithParty = Transaction & { party: Pick<Party, 'id' | 'partyCode' | 'name' | 'status'> };

type Ctx = {
  symbol: string;
  dateFormat: string;
  timezone: string;
  today: string;
  now: Date;
  generatedAtLabel: string;
  params: ReportParams;
};

function textCell(text: string, align: 'left' | 'right' | 'center' = 'left'): ReportCell {
  return { text, align };
}

function moneyCell(minor: bigint): ReportCell {
  return {
    text: formatMinor(minor),
    numeric: isSafeExcelNumber(minor) ? minorToNumber(minor) : null,
    numericType: 'money',
    align: 'right',
  };
}

function signedMoneyCell(minor: bigint): ReportCell {
  return {
    text: formatMinor(minor),
    numeric: isSafeExcelNumber(minor) ? minorToNumber(minor) : null,
    numericType: 'moneySigned',
    align: 'right',
  };
}

function blankMoneyCell(): ReportCell {
  return { text: '', numeric: null, numericType: 'money', align: 'right' };
}

function intCell(value: number): ReportCell {
  return { text: String(value), numeric: value, numericType: 'int', align: 'right' };
}

function balanceCell(minor: bigint): ReportCell {
  const kind = classifyBalance(minor);
  const abs = minor < 0n ? -minor : minor;
  const text = kind.kind === 'SETTLED' ? `${formatMinor(0n)} Settled` : `${formatMinor(abs)} ${kind.shortLabel}`;
  return {
    text,
    numeric: isSafeExcelNumber(minor) ? minorToNumber(minor) : null,
    numericType: 'balance',
    align: 'right',
  };
}

function dateCell(date: string, ctx: Ctx): ReportCell {
  return { isoDate: date, text: formatDateString(date, ctx.dateFormat), align: 'center' };
}

function paginate<T>(rows: T[], page: number, pageSize: number) {
  const totalRows = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    pagination: { page: safePage, pageSize, totalRows, totalPages },
  };
}

function buildTxnWhere(
  params: ReportParams,
  ctx: Ctx,
  overrides: { type?: 'DEBIT' | 'CREDIT'; startDate?: string | null; endDate?: string | null } = {},
): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = { deletedAt: null, ...entryFilter(params) };
  const startDate = overrides.startDate !== undefined ? overrides.startDate : params.startDate;
  const endDate = overrides.endDate !== undefined ? overrides.endDate : params.endDate;
  if (startDate || endDate) {
    where.transactionDate = {
      ...(startDate ? { gte: startDate } : {}),
      ...(endDate ? { lte: endDate } : {}),
    };
  }
  if (params.partyId) where.partyId = params.partyId;
  const type = overrides.type ?? (params.transactionType !== 'ALL' ? params.transactionType : undefined);
  if (type) where.transactionType = type;
  if (params.paymentMethod !== 'ALL') where.paymentMethod = params.paymentMethod;
  if (params.accountType !== 'ALL' || params.partyStatus !== 'ALL') {
    where.party = {
      ...(params.accountType !== 'ALL' ? { accountType: params.accountType } : {}),
      ...(params.partyStatus !== 'ALL' ? { status: params.partyStatus } : {}),
    };
  }
  return where;
}

function filterSummaryFor(params: ReportParams, ctx: Ctx, extras: string[] = []): string[] {
  const items: string[] = [];
  if (params.q) items.push('Search: ' + params.q);
  if (params.minAmount) items.push('Minimum: ' + params.minAmount);
  if (params.maxAmount) items.push('Maximum: ' + params.maxAmount);
  const range = describeRange(params.startDate, params.endDate, ctx.dateFormat);
  items.push(`Date Range: ${range}`);
  if (params.partyId && ctx.params.partyId) {
    // Party label is appended by the caller where needed; keep ID-free summary generic.
  }
  if (params.accountType !== 'ALL') items.push(`Account Type: ${labelFor(ACCOUNT_TYPES, params.accountType)}`);
  if (params.transactionType !== 'ALL')
    items.push(`Transaction Type: ${labelFor(TRANSACTION_TYPES, params.transactionType)}`);
  if (params.paymentMethod !== 'ALL') items.push(`Payment Method: ${labelFor(PAYMENT_METHODS, params.paymentMethod)}`);
  if (params.balanceType !== 'ALL') items.push(`Balance Type: ${labelFor(BALANCE_FILTERS, params.balanceType)}`);
  if (params.partyStatus !== 'ALL') items.push(`Party Status: ${labelFor(PARTY_STATUSES, params.partyStatus)}`);
  items.push(...extras);
  return items;
}

function totalsRow(cells: ReportCell[]): ReportRow {
  return { cells, kind: 'total' };
}

const TRANSACTION_COLUMNS = (amountHeader: string, single: boolean): ReportColumn[] =>
  single
    ? [
        { key: 'sr', header: 'Sr. No.', align: 'right' },
        { key: 'date', header: 'Date', align: 'center' },
        { key: 'number', header: 'Transaction No.', align: 'left' },
        { key: 'party', header: 'Party', align: 'left' },
        { key: 'description', header: 'Description', align: 'left' },
        { key: 'reference', header: 'Reference', align: 'left' },
        { key: 'method', header: 'Payment Method', align: 'left' },
        { key: 'amount', header: amountHeader, align: 'right' },
      ]
    : [
        { key: 'sr', header: 'Sr. No.', align: 'right' },
        { key: 'date', header: 'Date', align: 'center' },
        { key: 'number', header: 'Transaction No.', align: 'left' },
        { key: 'party', header: 'Party', align: 'left' },
        { key: 'type', header: 'Type', align: 'center' },
        { key: 'description', header: 'Description', align: 'left' },
        { key: 'reference', header: 'Reference', align: 'left' },
        { key: 'method', header: 'Payment Method', align: 'left' },
        { key: 'debit', header: 'Debit', align: 'right' },
        { key: 'credit', header: 'Credit', align: 'right' },
      ];

function transactionRowCells(
  txn: TxnWithParty,
  index: number,
  ctx: Ctx,
  singleType: 'DEBIT' | 'CREDIT' | null,
): ReportCell[] {
  const partyLabel = `${txn.party.name} (${txn.party.partyCode})`;
  if (singleType) {
    return [
      textCell(String(index + 1), 'right'),
      dateCell(txn.transactionDate, ctx),
      textCell(txn.transactionNumber),
      textCell(partyLabel),
      textCell(txn.description),
      textCell(txn.referenceNumber ?? '—'),
      textCell(labelFor(PAYMENT_METHODS, txn.paymentMethod)),
      moneyCell(txn.amountMinor),
    ];
  }
  return [
    textCell(String(index + 1), 'right'),
    dateCell(txn.transactionDate, ctx),
    textCell(txn.transactionNumber),
    textCell(partyLabel),
    textCell(txn.transactionType === 'DEBIT' ? 'Debit' : 'Credit', 'center'),
    textCell(txn.description),
    textCell(txn.referenceNumber ?? '—'),
    textCell(labelFor(PAYMENT_METHODS, txn.paymentMethod)),
    txn.transactionType === 'DEBIT' ? moneyCell(txn.amountMinor) : blankMoneyCell(),
    txn.transactionType === 'CREDIT' ? moneyCell(txn.amountMinor) : blankMoneyCell(),
  ];
}

async function buildTransactionReport(
  type: ReportType,
  ctx: Ctx,
  opts: {
    singleType: 'DEBIT' | 'CREDIT' | null;
    overrideStart?: string | null;
    overrideEnd?: string | null;
    amountHeader: string;
    title: string;
    fileBaseName: string;
    generatedFields?: boolean;
  },
): Promise<ReportResult> {
  const where = buildTxnWhere(ctx.params, ctx, {
    type: opts.singleType ?? undefined,
    startDate: opts.overrideStart,
    endDate: opts.overrideEnd,
  });
  const transactions = (await prisma.transaction.findMany({
    where,
    include: { party: { select: PARTY_SELECT } },
    orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })) as TxnWithParty[];

  let totalDebit = 0n;
  let totalCredit = 0n;
  const allRows: ReportRow[] = transactions.map((txn, index) => {
    if (txn.transactionType === 'DEBIT') totalDebit += txn.amountMinor;
    else totalCredit += txn.amountMinor;
    return { cells: transactionRowCells(txn, index, ctx, opts.singleType), kind: 'data' };
  });

  const columns = TRANSACTION_COLUMNS(opts.amountHeader, opts.singleType !== null);
  const totals: ReportRow[] = [];
  if (transactions.length > 0) {
    if (opts.singleType) {
      totals.push(
        totalsRow([
          textCell(''),
          textCell(''),
          textCell(''),
          textCell(''),
          textCell('Total', 'right'),
          textCell(''),
          textCell(''),
          moneyCell(opts.singleType === 'DEBIT' ? totalDebit : totalCredit),
        ]),
      );
    } else {
      totals.push(
        totalsRow([
          textCell(''),
          textCell(''),
          textCell(''),
          textCell(''),
          textCell('Total', 'right'),
          textCell(''),
          textCell(''),
          textCell(''),
          moneyCell(totalDebit),
          moneyCell(totalCredit),
        ]),
      );
    }
  }

  const summary: ReportSummaryItem[] = [
    { label: 'Transactions', value: String(transactions.length) },
    { label: 'Total Debit', value: formatMinor(totalDebit) },
    { label: 'Total Credit', value: formatMinor(totalCredit) },
    { label: 'Net (Debit − Credit)', value: formatMinor(totalDebit - totalCredit) },
  ];

  const page = paginate(allRows, ctx.params.page, ctx.params.pageSize);
  const rangeLabel = describeRange(ctx.params.startDate, ctx.params.endDate, ctx.dateFormat);

  return {
    type,
    title: opts.title,
    subtitle: REPORT_META[type].description,
    dateRangeLabel: rangeLabel,
    filterSummary: filterSummaryFor(ctx.params, ctx),
    generatedAt: ctx.now.toISOString(),
    orientation: 'landscape',
    columns,
    rows: page.rows,
    totals,
    summary,
    fileBaseName: opts.fileBaseName,
    pagination: page.pagination,
    emptyMessage: 'No transactions match the selected filters.',
    notes: ['Soft-deleted transactions are excluded from all totals and reports.'],
  };
}

async function buildPartyBalanceReport(
  type: ReportType,
  ctx: Ctx,
  mode: 'all' | 'receivable' | 'payable' | 'settled' | 'outstanding',
): Promise<ReportResult> {
  const params = ctx.params;
  const parties = await prisma.party.findMany({
    where: {
      ...(params.accountType !== 'ALL' ? { accountType: params.accountType } : {}),
      ...(params.partyStatus !== 'ALL' ? { status: params.partyStatus } : {}),
      ...(params.partyId ? { id: params.partyId } : {}),
    },
    orderBy: [{ partyCode: 'asc' }],
  });

  const financials = await computePartyFinancials({ parties, startDate: params.startDate, endDate: params.endDate });
  let filtered: PartyFinancials[] = financials;
  switch (mode) {
    case 'receivable':
      filtered = financials.filter((f) => f.closingBalanceMinor > 0n);
      break;
    case 'payable':
      filtered = financials.filter((f) => f.closingBalanceMinor < 0n);
      break;
    case 'settled':
      filtered = financials.filter((f) => f.closingBalanceMinor === 0n);
      break;
    case 'outstanding':
      filtered = financials.filter((f) => f.closingBalanceMinor !== 0n);
      break;
    case 'all':
    default:
      if (params.balanceType !== 'ALL') filtered = financials.filter((f) => f.closingKind === params.balanceType);
      break;
  }

  const today = ctx.today;
  const asOfEnd = params.endDate ?? null;
  const dateRangeLabel =
    mode === 'all' || mode === 'receivable' || mode === 'payable' || mode === 'settled' || mode === 'outstanding'
      ? describeRange(params.startDate, params.endDate, ctx.dateFormat)
      : describeRange(params.startDate, params.endDate, ctx.dateFormat);

  let columns: ReportColumn[];
  let toCells: (f: PartyFinancials, index: number) => ReportCell[];
  let totalsCells: (sums: {
    opening: bigint;
    debit: bigint;
    credit: bigint;
    closing: bigint;
    receivable: bigint;
    payable: bigint;
  }) => ReportCell[];
  let fileBaseName: string;
  let emptyMessage: string;

  if (mode === 'all') {
    columns = [
      { key: 'sr', header: 'Sr. No.', align: 'right' },
      { key: 'code', header: 'Party ID', align: 'left' },
      { key: 'name', header: 'Party Name', align: 'left' },
      { key: 'type', header: 'Account Type', align: 'left' },
      { key: 'phone', header: 'Phone', align: 'left' },
      { key: 'status', header: 'Status', align: 'center' },
      { key: 'opening', header: 'Opening', align: 'right' },
      { key: 'debit', header: 'Debit', align: 'right' },
      { key: 'credit', header: 'Credit', align: 'right' },
      { key: 'closing', header: 'Closing', align: 'right' },
      { key: 'kind', header: 'Balance Type', align: 'center' },
    ];
    toCells = (f, index) => [
      textCell(String(index + 1), 'right'),
      textCell(f.party.partyCode),
      textCell(f.party.name),
      textCell(labelFor(ACCOUNT_TYPES, f.party.accountType)),
      textCell(f.party.phone ?? '—'),
      textCell(f.party.status === 'ACTIVE' ? 'Active' : 'Archived', 'center'),
      balanceCell(f.openingBalanceMinor),
      moneyCell(f.periodDebitMinor),
      moneyCell(f.periodCreditMinor),
      balanceCell(f.closingBalanceMinor),
      textCell(classifyBalance(f.closingBalanceMinor).label, 'center'),
    ];
    totalsCells = (s) => [
      textCell(''),
      textCell(''),
      textCell('Total', 'left'),
      textCell(''),
      textCell(''),
      textCell(''),
      balanceCell(s.opening),
      moneyCell(s.debit),
      moneyCell(s.credit),
      balanceCell(s.closing),
      textCell(''),
    ];
    fileBaseName = 'All-Parties-Balance';
    emptyMessage = 'No parties match the selected filters.';
  } else if (mode === 'outstanding') {
    columns = [
      { key: 'sr', header: 'Sr. No.', align: 'right' },
      { key: 'code', header: 'Party ID', align: 'left' },
      { key: 'name', header: 'Party Name', align: 'left' },
      { key: 'type', header: 'Account Type', align: 'left' },
      { key: 'phone', header: 'Phone', align: 'left' },
      { key: 'status', header: 'Status', align: 'center' },
      { key: 'balance', header: 'Balance', align: 'right' },
      { key: 'kind', header: 'Balance Type', align: 'center' },
      { key: 'amount', header: mode === 'outstanding' ? 'Outstanding Amount' : 'Amount', align: 'right' },
    ];
    toCells = (f, index) => {
      const abs = f.closingBalanceMinor < 0n ? -f.closingBalanceMinor : f.closingBalanceMinor;
      return [
        textCell(String(index + 1), 'right'),
        textCell(f.party.partyCode),
        textCell(f.party.name),
        textCell(labelFor(ACCOUNT_TYPES, f.party.accountType)),
        textCell(f.party.phone ?? '—'),
        textCell(f.party.status === 'ACTIVE' ? 'Active' : 'Archived', 'center'),
        balanceCell(f.closingBalanceMinor),
        textCell(classifyBalance(f.closingBalanceMinor).label, 'center'),
        moneyCell(abs),
      ];
    };
    totalsCells = (s) => [
      textCell(''),
      textCell(''),
      textCell('Total', 'left'),
      textCell(''),
      textCell(''),
      textCell(''),
      balanceCell(s.closing),
      textCell(''),
      textCell(''),
    ];
    fileBaseName = 'Outstanding-Balances-Report';
    emptyMessage = 'No outstanding party balances for the selected filters.';
  } else {
    const isReceivable = mode === 'receivable';
    const isPayable = mode === 'payable';
    const amountHeader = isReceivable ? 'Receivable Amount' : isPayable ? 'Payable Amount' : 'Balance Amount';
    columns = [
      { key: 'sr', header: 'Sr. No.', align: 'right' },
      { key: 'code', header: 'Party ID', align: 'left' },
      { key: 'name', header: 'Party Name', align: 'left' },
      { key: 'type', header: 'Account Type', align: 'left' },
      { key: 'phone', header: 'Phone', align: 'left' },
      { key: 'status', header: 'Status', align: 'center' },
      { key: 'opening', header: 'Opening', align: 'right' },
      { key: 'debit', header: 'Debit', align: 'right' },
      { key: 'credit', header: 'Credit', align: 'right' },
      { key: 'amount', header: amountHeader, align: 'right' },
    ];
    toCells = (f, index) => {
      const abs = f.closingBalanceMinor < 0n ? -f.closingBalanceMinor : f.closingBalanceMinor;
      return [
        textCell(String(index + 1), 'right'),
        textCell(f.party.partyCode),
        textCell(f.party.name),
        textCell(labelFor(ACCOUNT_TYPES, f.party.accountType)),
        textCell(f.party.phone ?? '—'),
        textCell(f.party.status === 'ACTIVE' ? 'Active' : 'Archived', 'center'),
        balanceCell(f.openingBalanceMinor),
        moneyCell(f.periodDebitMinor),
        moneyCell(f.periodCreditMinor),
        isReceivable || isPayable || mode === 'settled' ? moneyCell(abs) : balanceCell(f.closingBalanceMinor),
      ];
    };
    totalsCells = (s) => [
      textCell(''),
      textCell(''),
      textCell('Total', 'left'),
      textCell(''),
      textCell(''),
      textCell(''),
      balanceCell(s.opening),
      moneyCell(s.debit),
      moneyCell(s.credit),
      moneyCell(mode === 'settled' ? s.closing : isReceivable ? s.receivable : isPayable ? s.payable : s.closing),
    ];
    fileBaseName = isReceivable
      ? `Receivables-Report-${asOfEnd ?? today}`
      : isPayable
        ? `Payables-Report-${asOfEnd ?? today}`
        : `Settled-Accounts-Report-${asOfEnd ?? today}`;
    emptyMessage = isReceivable
      ? 'No receivable accounts for the selected filters.'
      : isPayable
        ? 'No payable accounts for the selected filters.'
        : 'No settled accounts for the selected filters.';
  }

  const allRows: ReportRow[] = filtered.map((f, index) => ({ cells: toCells(f, index), kind: 'data' }));

  let opening = 0n;
  let debit = 0n;
  let credit = 0n;
  let closing = 0n;
  let receivable = 0n;
  let payable = 0n;
  for (const f of filtered) {
    opening += f.openingBalanceMinor;
    debit += f.periodDebitMinor;
    credit += f.periodCreditMinor;
    closing += f.closingBalanceMinor;
    if (f.closingBalanceMinor > 0n) receivable += f.closingBalanceMinor;
    else if (f.closingBalanceMinor < 0n) payable += -f.closingBalanceMinor;
  }

  const totals: ReportRow[] =
    filtered.length > 0 ? [totalsRow(totalsCells({ opening, debit, credit, closing, receivable, payable }))] : [];

  const summary: ReportSummaryItem[] = [
    { label: 'Parties', value: String(filtered.length) },
    { label: 'Total Debit', value: formatMinor(debit) },
    { label: 'Total Credit', value: formatMinor(credit) },
    {
      label: 'Balance As Of',
      value: asOfEnd
        ? formatDateString(asOfEnd, ctx.dateFormat)
        : `All dates (as of ${formatDateString(ctx.today, ctx.dateFormat)})`,
    },
    ...(mode === 'receivable' || mode === 'outstanding' || mode === 'all'
      ? [{ label: 'Total Receivables', value: formatMinor(receivable) }]
      : []),
    ...(mode === 'payable' || mode === 'outstanding' || mode === 'all'
      ? [{ label: 'Total Payables', value: formatMinor(payable) }]
      : []),
    ...(mode === 'all' ? [{ label: 'Net Outstanding', value: formatMinor(receivable - payable) }] : []),
  ];

  const page = paginate(allRows, params.page, params.pageSize);
  const filterSummary = filterSummaryFor(params, ctx);

  return {
    type,
    title: REPORT_META[type].title,
    subtitle: REPORT_META[type].description,
    dateRangeLabel,
    filterSummary,
    generatedAt: ctx.now.toISOString(),
    orientation: 'landscape',
    columns,
    rows: page.rows,
    totals,
    summary,
    fileBaseName,
    pagination: page.pagination,
    emptyMessage,
    notes: [
      asOfEnd
        ? `Closing balances are calculated as of ${formatDateString(asOfEnd, ctx.dateFormat)}.`
        : 'Closing balances include all valid transactions up to today.',
      'Archived parties are included in financial totals; soft-deleted transactions are excluded.',
      'Receivables and payables are calculated from each party’s independent balance.',
    ],
  };
}

async function buildPartyLedgerReport(ctx: Ctx): Promise<ReportResult> {
  const params = ctx.params;
  if (!params.partyId) {
    throw badRequest('Select a party to generate the ledger report.', { partyId: ['Party is required.'] });
  }
  const { party, ledger, startDate, endDate } = await computePartyLedger({
    partyId: params.partyId,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  const columns: ReportColumn[] = [
    { key: 'sr', header: 'Sr No', align: 'right' },
    { key: 'date', header: 'Date', align: 'center' },
    { key: 'description', header: 'Details', align: 'left' },
    { key: 'narration', header: 'Narration', align: 'left' },
    { key: 'debit', header: 'Debit', align: 'right' },
    { key: 'credit', header: 'Credit', align: 'right' },
    { key: 'balance', header: 'Balance', align: 'right' },
  ];

  let sr = 0;
  const allRows: ReportRow[] = ledger.rows.map((row) => {
    if (row.kind === 'OPENING') {
      return {
        kind: 'opening',
        cells: [
          textCell('—', 'right'),
          dateCell(row.date, ctx),
          textCell('Opening Balance'),
          textCell('—'),
          blankMoneyCell(),
          blankMoneyCell(),
          balanceCell(row.balanceMinor),
        ],
      };
    }
    sr += 1;
    return {
      kind: 'data',
      cells: [
        textCell([sr, row.transactionNumber].join('\n'), 'right'),
        dateCell(row.date, ctx),
        textCell(row.description),
        textCell(row.narration ?? ''),
        row.debitMinor > 0n ? moneyCell(row.debitMinor) : blankMoneyCell(),
        row.creditMinor > 0n ? moneyCell(row.creditMinor) : blankMoneyCell(),
        balanceCell(row.balanceMinor),
      ],
    };
  });

  const totals: ReportRow[] =
    ledger.rows.length > 0
      ? [
          totalsRow([
            textCell(''),
            textCell(''),
            textCell(''),
            textCell('Total', 'left'),
            moneyCell(ledger.totalDebitMinor),
            moneyCell(ledger.totalCreditMinor),
            balanceCell(ledger.closingBalanceMinor),
          ]),
        ]
      : [];

  const closingKind = ledger.closingKind;
  const summary: ReportSummaryItem[] = [
    {
      label: 'Opening Balance',
      value: `${formatMinor(ledger.openingBalanceMinor < 0n ? -ledger.openingBalanceMinor : ledger.openingBalanceMinor)}${classifyBalance(ledger.openingBalanceMinor).shortLabel ? ` ${classifyBalance(ledger.openingBalanceMinor).shortLabel}` : ''}`,
    },
    { label: 'Total Debit', value: formatMinor(ledger.totalDebitMinor) },
    { label: 'Total Credit', value: formatMinor(ledger.totalCreditMinor) },
    {
      label: 'Closing Balance',
      value: `${formatMinor(ledger.closingBalanceMinor < 0n ? -ledger.closingBalanceMinor : ledger.closingBalanceMinor)}${closingKind.shortLabel ? ` ${closingKind.shortLabel}` : ''} (${closingKind.label})`,
    },
    { label: 'Balance Type', value: closingKind.label },
  ];

  const notes: string[] = ['Soft-deleted transactions are excluded from this statement.'];
  if (startDate) {
    notes.push(
      `Period opening balance carries forward all valid transactions dated before ${formatDateString(startDate, ctx.dateFormat)}.`,
    );
  }
  if (ledger.openingAdjustmentIncluded) {
    notes.push(
      `The opening balance becomes effective within the selected period and is shown as a separate adjustment row, counted exactly once.`,
    );
  }

  const page = paginate(allRows, params.page, params.pageSize);
  const rangeLabel = describeRange(startDate, endDate, ctx.dateFormat);

  return {
    type: 'party-ledger',
    title: 'Party Ledger Report',
    subtitle: REPORT_META['party-ledger'].description,
    dateRangeLabel: rangeLabel,
    filterSummary: [
      `Date Range: ${rangeLabel}`,
      `Party: ${party.name} (${party.partyCode})`,
      `Account Type: ${labelFor(ACCOUNT_TYPES, party.accountType)}`,
      `Party Status: ${party.status === 'ACTIVE' ? 'Active' : 'Archived'}`,
    ],
    generatedAt: ctx.now.toISOString(),
    orientation: 'landscape',
    columns,
    rows: page.rows,
    totals,
    summary,
    fileBaseName: `Party-Ledger-${party.partyCode}`,
    pagination: page.pagination,
    emptyMessage: 'No ledger entries for the selected period.',
    notes,
  };
}

async function buildPeriodicReport(type: 'monthly' | 'yearly', ctx: Ctx): Promise<ReportResult> {
  const params = ctx.params;
  const where = buildTxnWhere(params, ctx);
  const txns = await prisma.transaction.findMany({
    where,
    select: { transactionDate: true, transactionType: true, amountMinor: true },
    orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  });

  const buckets = new Map<string, { debit: bigint; credit: bigint; count: number }>();
  for (const t of txns) {
    const key = type === 'monthly' ? monthKey(t.transactionDate) : t.transactionDate.slice(0, 4);
    const bucket = buckets.get(key) ?? { debit: 0n, credit: 0n, count: 0 };
    if (t.transactionType === 'DEBIT') bucket.debit += t.amountMinor;
    else bucket.credit += t.amountMinor;
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  let keys: string[];
  if (type === 'monthly') {
    if (params.startDate && params.endDate) {
      keys = listMonthKeys(params.startDate, params.endDate, 600);
    } else if (params.startDate) {
      const last = [...buckets.keys()].sort().pop();
      keys = last ? listMonthKeys(params.startDate, `${last}-01`, 600) : [];
    } else if (params.endDate) {
      const first = [...buckets.keys()].sort()[0];
      keys = first ? listMonthKeys(`${first}-01`, params.endDate, 600) : [];
    } else {
      keys = [...buckets.keys()].sort();
    }
  } else {
    const years = new Set<string>(buckets.keys());
    if (params.startDate) years.add(params.startDate.slice(0, 4));
    if (params.endDate) years.add(params.endDate.slice(0, 4));
    const sorted = [...years].sort();
    if (sorted.length > 1) {
      const from = Number(sorted[0]);
      const to = Number(sorted[sorted.length - 1]);
      if (to - from <= 100) {
        keys = [];
        for (let y = from; y <= to; y += 1) keys.push(String(y));
      } else keys = sorted;
    } else keys = sorted;
  }

  let totalDebit = 0n;
  let totalCredit = 0n;
  let totalCount = 0;
  const allRows: ReportRow[] = keys.map((key) => {
    const bucket = buckets.get(key) ?? { debit: 0n, credit: 0n, count: 0 };
    totalDebit += bucket.debit;
    totalCredit += bucket.credit;
    totalCount += bucket.count;
    const net = bucket.debit - bucket.credit;
    return {
      kind: 'data',
      cells: [
        textCell(type === 'monthly' ? monthLabel(key) : key),
        moneyCell(bucket.debit),
        moneyCell(bucket.credit),
        signedMoneyCell(net),
        intCell(bucket.count),
      ],
    };
  });

  const columns: ReportColumn[] = [
    { key: 'period', header: type === 'monthly' ? 'Month' : 'Year', align: 'left' },
    { key: 'debit', header: 'Debit', align: 'right' },
    { key: 'credit', header: 'Credit', align: 'right' },
    { key: 'net', header: 'Net (Debit − Credit)', align: 'right' },
    { key: 'count', header: 'Transactions', align: 'right' },
  ];

  const totals: ReportRow[] =
    allRows.length > 0
      ? [
          totalsRow([
            textCell('Total'),
            moneyCell(totalDebit),
            moneyCell(totalCredit),
            signedMoneyCell(totalDebit - totalCredit),
            intCell(totalCount),
          ]),
        ]
      : [];

  const summary: ReportSummaryItem[] = [
    { label: type === 'monthly' ? 'Months' : 'Years', value: String(allRows.length) },
    { label: 'Transactions', value: String(totalCount) },
    { label: 'Total Debit', value: formatMinor(totalDebit) },
    { label: 'Total Credit', value: formatMinor(totalCredit) },
    { label: 'Net (Debit − Credit)', value: formatMinor(totalDebit - totalCredit) },
  ];

  const page = paginate(allRows, params.page, params.pageSize);
  const lastKey = keys[keys.length - 1];
  const suffix = type === 'monthly' ? (lastKey ?? ctx.today.slice(0, 7)) : (lastKey ?? ctx.today.slice(0, 4));

  return {
    type,
    title: REPORT_META[type].title,
    subtitle: REPORT_META[type].description,
    dateRangeLabel: describeRange(params.startDate, params.endDate, ctx.dateFormat),
    filterSummary: filterSummaryFor(params, ctx),
    generatedAt: ctx.now.toISOString(),
    orientation: 'portrait',
    columns,
    rows: page.rows,
    totals,
    summary,
    fileBaseName: `${type === 'monthly' ? 'Monthly' : 'Yearly'}-Transactions-${suffix}`,
    pagination: page.pagination,
    emptyMessage: 'No transactions match the selected filters.',
    notes: ['Soft-deleted transactions are excluded from all totals.'],
  };
}

/**
 * Build any of the 12 required reports from the centralized accounting services.
 * `paginate: false` returns every matching row (used for PDF/Excel exports).
 */
export async function buildReport(
  type: ReportType,
  inputParams: ReportParams,
  options: { paginate?: boolean } = {},
): Promise<ReportResult> {
  const params: ReportParams =
    options.paginate === false ? { ...inputParams, page: 1, pageSize: 1_000_000 } : inputParams;
  const settings = await getSettingsRecord();
  const timezone = settings.timezone;
  const today = getTodayInTimeZone(timezone);
  const now = new Date();
  const ctx: Ctx = {
    symbol: settings.currencySymbol,
    dateFormat: settings.dateFormat,
    timezone,
    today,
    now,
    generatedAtLabel: formatDateTime(now, timezone, settings.dateFormat),
    params,
  };

  if (params.partyId) {
    const party = await prisma.party.findUnique({ where: { id: params.partyId }, select: { id: true } });
    if (!party) {
      throw badRequest('The selected party does not exist.', { partyId: ['Select a valid party.'] });
    }
  }

  let result: ReportResult;
  switch (type) {
    case 'party-ledger':
      result = await buildPartyLedgerReport(ctx);
      break;
    case 'parties':
      result = await buildPartyBalanceReport('parties', ctx, 'all');
      break;
    case 'receivables':
      result = await buildPartyBalanceReport('receivables', ctx, 'receivable');
      break;
    case 'payables':
      result = await buildPartyBalanceReport('payables', ctx, 'payable');
      break;
    case 'settled':
      result = await buildPartyBalanceReport('settled', ctx, 'settled');
      break;
    case 'outstanding':
      result = await buildPartyBalanceReport('outstanding', ctx, 'outstanding');
      break;
    case 'debit':
      result = await buildTransactionReport('debit', ctx, {
        singleType: 'DEBIT',
        amountHeader: 'Debit Amount',
        title: REPORT_META.debit.title,
        fileBaseName: 'Debit-Transactions',
      });
      break;
    case 'credit':
      result = await buildTransactionReport('credit', ctx, {
        singleType: 'CREDIT',
        amountHeader: 'Credit Amount',
        title: REPORT_META.credit.title,
        fileBaseName: 'Credit-Transactions',
      });
      break;
    case 'transactions':
      result = await buildTransactionReport('transactions', ctx, {
        singleType: null,
        amountHeader: 'Debit / Credit',
        title: REPORT_META.transactions.title,
        fileBaseName: 'Transactions-Report',
      });
      break;
    case 'daily': {
      const day = params.startDate ?? params.endDate ?? today;
      const rangeParams: ReportParams = { ...params, startDate: day, endDate: day };
      const dailyCtx: Ctx = { ...ctx, params: rangeParams };
      result = await buildTransactionReport('daily', dailyCtx, {
        singleType: null,
        amountHeader: 'Debit / Credit',
        title: REPORT_META.daily.title,
        fileBaseName: `Daily-Transactions-${day}`,
      });
      break;
    }
    case 'custom': {
      const startDate = params.startDate ?? startOfMonth(today);
      const endDate = params.endDate ?? (params.startDate ? endOfMonth(params.startDate) : endOfMonth(today));
      if (startDate > endDate) {
        throw badRequest('End date cannot be before start date.', {
          endDate: ['End date cannot be before start date.'],
        });
      }
      const rangeParams: ReportParams = { ...params, startDate, endDate };
      const customCtx: Ctx = { ...ctx, params: rangeParams };
      result = await buildTransactionReport('custom', customCtx, {
        singleType: null,
        amountHeader: 'Debit / Credit',
        title: REPORT_META.custom.title,
        fileBaseName: `Custom-Range-${startDate}_to_${endDate}`,
      });
      break;
    }
    case 'monthly':
    case 'yearly':
      result = await buildPeriodicReport(type, ctx);
      break;
    default:
      throw badRequest('Unknown report type.');
  }

  return result;
}

export type { PartyFinancials };
export { toLedgerPartyDTO };

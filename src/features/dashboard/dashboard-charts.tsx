'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/shared/empty-state';
import { useSettings } from '@/hooks/use-settings';
import { formatMoney } from '@/lib/money';

const DEBIT_COLOR = '#2563eb';
const CREDIT_COLOR = '#0d9488';
const RECEIVABLE_COLOR = '#059669';
const PAYABLE_COLOR = '#e11d48';

function formatMajorTick(value: number): string {
  try {
    return new Intl.NumberFormat('en-PK', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  } catch {
    return String(value);
  }
}

// Approximate coordinates only. Tooltips retain the original integer amounts.
function chartValue(minor: bigint) {
  return Number(minor) / 100;
}

export function MonthlyFlowChart({
  monthly,
}: {
  monthly: Array<{ month: string; label: string; debitMinor: string; creditMinor: string; transactionCount: number }>;
}) {
  const { currencySymbol } = useSettings();
  const hasData = monthly.some(
    (m) => m.transactionCount > 0 || BigInt(m.debitMinor) > 0n || BigInt(m.creditMinor) > 0n,
  );
  const data = monthly.map((m) => ({
    label: m.label,
    debitMinor: m.debitMinor,
    creditMinor: m.creditMinor,
    Debit: chartValue(BigInt(m.debitMinor)),
    Credit: chartValue(BigInt(m.creditMinor)),
  }));

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <BarChart3 className="size-4 text-primary" /> Monthly Debit vs Credit
        </CardTitle>
        <CardDescription>Debit and credit activity for the selected range (maximum 24 months shown).</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          <EmptyState
            icon={BarChart3}
            title="No transaction activity in this period"
            description="Monthly debit and credit totals will appear here once transactions are recorded in the selected date range."
            className="h-[260px]"
          />
        ) : (
          <div
            className="h-[260px] w-full"
            role="img"
            aria-label="Bar chart comparing monthly debit and credit amounts"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                  width={52}
                  tickFormatter={formatMajorTick}
                />
                <Tooltip
                  formatter={(_, name, item) =>
                    formatMoney(
                      BigInt(name === 'Debit' ? item.payload.debitMinor : item.payload.creditMinor),
                      currencySymbol,
                    )
                  }
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--popover)',
                    color: 'var(--popover-foreground)',
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Debit" fill={DEBIT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="Credit" fill={CREDIT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MonthlyTrendChart({
  monthly,
}: {
  monthly: Array<{ month: string; label: string; debitMinor: string; creditMinor: string; transactionCount: number }>;
}) {
  const hasData = monthly.some((m) => m.transactionCount > 0);
  const data = monthly.map((m) => ({ label: m.label, Transactions: m.transactionCount }));

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <LineChartIcon className="size-4 text-primary" /> Monthly Transaction Trend
        </CardTitle>
        <CardDescription>Number of valid transactions recorded each month in the selected range.</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          <EmptyState
            icon={LineChartIcon}
            title="No transaction trend to display"
            description="The trend line will appear after transactions are recorded in this date range."
            className="h-[240px]"
          />
        ) : (
          <div className="h-[240px] w-full" role="img" aria-label="Line chart showing monthly transaction counts">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-border" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} width={36} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--popover)',
                    color: 'var(--popover-foreground)',
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="Transactions"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function OutstandingDonut({
  receivablesMinor,
  payablesMinor,
}: {
  receivablesMinor: string;
  payablesMinor: string;
}) {
  const { currencySymbol } = useSettings();
  const receivables = BigInt(receivablesMinor);
  const payables = BigInt(payablesMinor);
  const hasData = receivables > 0n || payables > 0n;
  const data = [
    { name: 'Receivables', value: chartValue(receivables), color: RECEIVABLE_COLOR },
    { name: 'Payables', value: chartValue(payables), color: PAYABLE_COLOR },
  ].filter((d) => d.value > 0);

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <PieChartIcon className="size-4 text-primary" /> Receivables vs Payables
        </CardTitle>
        <CardDescription>Independent party balances as of the selected end date.</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          <EmptyState
            icon={PieChartIcon}
            title="No outstanding balances"
            description="All party accounts are settled (or no parties exist yet) as of the selected end date."
            className="h-[240px]"
          />
        ) : (
          <div className="space-y-2">
            <div className="h-[190px] w-full" role="img" aria-label="Donut chart of total receivables and payables">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {data.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(_, name) =>
                      formatMoney(name === 'Receivables' ? receivables : payables, currencySymbol)
                    }
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--popover)',
                      color: 'var(--popover-foreground)',
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                <p className="flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
                  <span className="size-2 rounded-full" style={{ background: RECEIVABLE_COLOR }} /> Receivables
                </p>
                <p className="mt-0.5 truncate font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
                  {formatMoney(receivables, currencySymbol)}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 dark:border-rose-900 dark:bg-rose-950/40">
                <p className="flex items-center gap-1.5 font-medium text-rose-800 dark:text-rose-300">
                  <span className="size-2 rounded-full" style={{ background: PAYABLE_COLOR }} /> Payables
                </p>
                <p className="mt-0.5 truncate font-bold tabular-nums text-rose-900 dark:text-rose-200">
                  {formatMoney(payables, currencySymbol)}
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

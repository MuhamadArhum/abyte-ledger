import type { ReportParams } from '@/validations/report';
export type ReportFilterValues = {
  startDate: string;
  endDate: string;
  partyId: string;
  accountType: ReportParams['accountType'];
  transactionType: ReportParams['transactionType'];
  paymentMethod: ReportParams['paymentMethod'];
  balanceType: ReportParams['balanceType'];
  partyStatus: ReportParams['partyStatus'];
  pageSize: number;
};

export function reportsFilterParams(values: ReportFilterValues): Record<string, string | undefined> {
  return {
    startDate: values.startDate || undefined,
    endDate: values.endDate || undefined,
    partyId: values.partyId || undefined,
    accountType: values.accountType !== 'ALL' ? values.accountType : undefined,
    transactionType: values.transactionType !== 'ALL' ? values.transactionType : undefined,
    paymentMethod: values.paymentMethod !== 'ALL' ? values.paymentMethod : undefined,
    balanceType: values.balanceType !== 'ALL' ? values.balanceType : undefined,
    partyStatus: values.partyStatus !== 'ALL' ? values.partyStatus : undefined,
    pageSize: values.pageSize !== 10 ? String(values.pageSize) : undefined,
  };
}

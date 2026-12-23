'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDownCircle, ArrowLeft, ArrowUpCircle, Calculator, Info, Loader2, Save, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { PAYMENT_METHODS } from '@/constants';
import { apiFetch } from '@/lib/client';
import { formatDateString } from '@/lib/dates';
import { minorToDecimalString, parseAmountToMinor } from '@/lib/money';
import { cn } from '@/lib/utils';
import {
  transactionFormSchema,
  type TransactionFormInput,
  type TransactionFormValues,
} from '@/validations/transaction';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PartyCombobox } from '@/components/shared/party-combobox';
import { BalanceText } from '@/components/shared/money';
import type { PartyOptionDTO, TransactionDTO } from '@/types';

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

const NO_METHOD = 'NONE';

export function TransactionForm({
  mode,
  transaction,
  inline = false,
  initialParty = null,
  defaultDate,
  defaultType = 'DEBIT',
}: {
  mode: 'create' | 'edit';
  transaction?: TransactionDTO;
  inline?: boolean;
  initialParty?: PartyOptionDTO | null;
  defaultDate: string;
  defaultType?: 'DEBIT' | 'CREDIT';
}) {
  const [details, setDetails] = useState(mode === 'edit');
  const router = useRouter();
  const { currencySymbol, dateFormat } = useSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const [choice, setSelectedParty] = useState<PartyOptionDTO | null>(initialParty);
  const selectedParty = inline ? initialParty : choice;
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const defaultValues: TransactionFormInput = transaction
    ? {
        transactionDate: transaction.transactionDate,
        partyId: transaction.partyId,
        transactionType: transaction.transactionType,
        amount: minorToDecimalString(BigInt(transaction.amountMinor)),
        description: transaction.description,
        narration: transaction.narration ?? '',
        referenceNumber: transaction.referenceNumber ?? '',
        paymentMethod: transaction.paymentMethod ?? '',
        notes: transaction.notes ?? '',
        idempotencyKey,
      }
    : {
        transactionDate: defaultDate,
        partyId: initialParty?.id ?? '',
        transactionType: defaultType,
        amount: '',
        description: '',
        narration: '',
        referenceNumber: '',
        paymentMethod: '',
        notes: '',
        idempotencyKey,
      };

  const {
    reset,
    register,
    handleSubmit,
    setValue,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormInput, unknown, TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues,
  });

  const entryDate = useWatch({ control, name: 'transactionDate' });
  const transactionType = useWatch({ control, name: 'transactionType' });
  const partyId = useWatch({ control, name: 'partyId' });
  const amountValue = useWatch({ control, name: 'amount' }) ?? '';
  const paymentMethod = useWatch({ control, name: 'paymentMethod' }) ?? '';

  const parsedAmount = useMemo(() => parseAmountToMinor(amountValue.trim() || '0', { allowZero: true }), [amountValue]);
  const projected = useMemo(() => {
    if (!selectedParty || mode !== 'create') return null;
    if (!parsedAmount.ok || parsedAmount.value <= 0n) return null;
    const current = BigInt(selectedParty.balanceMinor);
    const change = transactionType === 'CREDIT' ? -parsedAmount.value : parsedAmount.value;
    return current + change;
  }, [selectedParty, parsedAmount, transactionType, mode]);

  const isDebit = transactionType === 'DEBIT';

  const onSubmit = async (values: TransactionFormValues) => {
    setFormError(null);
    const { idempotencyKey: key, ...fields } = values;
    const url = mode === 'create' ? '/api/transactions' : `/api/transactions/${transaction?.id}`;
    const payload = mode === 'create' ? { ...fields, idempotencyKey: key } : fields;
    const result = await apiFetch<TransactionDTO>(url, {
      method: mode === 'create' ? 'POST' : 'PATCH',
      body: JSON.stringify(payload),
    });
    if (!result.ok) {
      setFormError(result.message);
      if (result.fieldErrors) {
        let matched = false;
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (field in values) {
            setError(field as keyof TransactionFormInput, { type: 'server', message: messages[0] });
            matched = true;
          }
        }
        if (!matched) toast.error(result.message);
      } else {
        toast.error(result.message);
      }
      return;
    }
    toast.success(
      mode === 'create'
        ? `${result.data.transactionType === 'DEBIT' ? 'Debit' : 'Credit'} transaction ${result.data.transactionNumber} recorded successfully.`
        : `Transaction ${result.data.transactionNumber} updated successfully.`,
    );
    if (inline) {
      reset({ ...defaultValues, transactionDate: values.transactionDate, idempotencyKey: crypto.randomUUID() });
      router.refresh();
      requestAnimationFrame(() => document.getElementById('txn-description')?.focus());
      return;
    }
    router.push(`/transactions/${result.data.id}`);
    router.refresh();
  };

  if (!details) {
    return (
      <form
        aria-label="Quick entry"
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="entry-panel print-hide rounded-xl border bg-card shadow-sm"
      >
        <fieldset disabled={isSubmitting} className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 text-sm">
            {inline ? (
              <strong className="flex items-center gap-2">
                <Calculator className="size-4 text-primary" />
                New entry
              </strong>
            ) : (
              <div className="w-full sm:w-64">
                <PartyCombobox
                  id="txn-party"
                  value={partyId}
                  selected={selectedParty}
                  onChange={(p) => {
                    setSelectedParty(p);
                    setValue('partyId', p?.id ?? '', { shouldValidate: true });
                  }}
                  disabled={isSubmitting}
                  invalid={!!errors.partyId}
                />
              </div>
            )}
            {selectedParty && (
              <span className="ml-auto text-xs text-muted-foreground">
                Current balance <BalanceText minor={selectedParty.balanceMinor} short />
              </span>
            )}
            {!inline && (
              <button type="button" className="ml-auto text-primary hover:underline" onClick={() => setDetails(true)}>
                More details
              </button>
            )}
          </div>
          <div className="entry-grid">
            <div className="col-span-2 xl:col-span-1 grid gap-2 text-sm font-medium">
              <span>Sr No</span>
              <span className="py-2 text-muted-foreground">Auto</span>
            </div>
            <label className="col-span-2 grid gap-2 text-sm font-medium xl:col-span-1">
              Date
              <Input type="date" id="txn-date" {...register('transactionDate')} />
            </label>
            <label className="col-span-2 grid gap-2 text-sm font-medium xl:col-span-1">
              Details
              <Input placeholder="Entry details" id="txn-description" {...register('description')} />
            </label>
            <label className="col-span-2 grid gap-2 text-sm font-medium xl:col-span-1">
              Narration
              <Input placeholder="Optional" maxLength={500} {...register('narration')} />
            </label>
            {(['DEBIT', 'CREDIT'] as const).map((type) => {
              const active = transactionType === type;
              const label = type === 'DEBIT' ? 'Debit' : 'Credit';
              return (
                <label data-side={type} key={type} className="grid gap-2 text-sm font-medium">
                  {label}
                  <Input
                    inputMode="decimal"
                    aria-label={label}
                    placeholder="0.00"
                    className={cn('text-right tabular-nums', active && 'border-primary/60')}
                    disabled={!active && !!amountValue}
                    value={active ? amountValue : ''}
                    onFocus={() => {
                      if (!amountValue) setValue('transactionType', type);
                    }}
                    onChange={(e) => {
                      setValue('transactionType', type);
                      setValue('amount', e.target.value, { shouldValidate: !!errors.amount });
                    }}
                  />
                </label>
              );
            })}
            <div className="grid gap-2 text-sm font-medium text-right break-all col-span-2 xl:col-span-1">
              <span>Balance</span>
              <output className="py-2">
                {selectedParty ? <BalanceText minor={projected ?? selectedParty.balanceMinor} short /> : 'Auto'}
              </output>
            </div>
            <Button type="submit" className="h-10 self-end">
              <Save className="size-4" />
              {isSubmitting ? 'Saving...' : 'Save Entry'}
            </Button>
          </div>
          {(formError || Object.keys(errors).length > 0) && (
            <p role="alert" className="px-4 pb-3 text-sm text-destructive">
              {formError ||
                Object.values(errors)
                  .map((e) => e.message)
                  .join(' ')}
            </p>
          )}
        </fieldset>
      </form>
    );
  }
  const typeOptions = [
    {
      value: 'DEBIT' as const,
      title: 'Debit Entry',
      description: 'Money receivable from the party. Increases their balance (Dr).',
      icon: ArrowDownCircle,
      activeClass:
        'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100',
      iconClass: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      value: 'CREDIT' as const,
      title: 'Credit Entry',
      description: 'Money payable to the party. Decreases their balance (Cr).',
      icon: ArrowUpCircle,
      activeClass:
        'border-rose-500 bg-rose-50 text-rose-900 ring-1 ring-rose-500 dark:bg-rose-950/50 dark:text-rose-100',
      iconClass: 'text-rose-600 dark:text-rose-400',
    },
  ];

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && (
        <Alert variant="destructive">
          <AlertTitle>Could not save transaction</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Transaction Type</CardTitle>
          <CardDescription>
            Choose whether this entry increases the amount receivable (Debit) or the amount payable (Credit).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Transaction type" className="grid gap-3 sm:grid-cols-2">
            {typeOptions.map((option) => {
              const Icon = option.icon;
              const active = transactionType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`txn-type-${option.value}`}
                  onClick={() => setValue('transactionType', option.value, { shouldValidate: true, shouldDirty: true })}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-3 text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    active
                      ? option.activeClass
                      : 'border-border bg-background hover:border-primary/40 hover:bg-muted/40',
                  )}
                >
                  <Icon className={cn('mt-0.5 size-5 shrink-0', active ? option.iconClass : 'text-muted-foreground')} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{option.title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <FieldError message={errors.transactionType?.message} />
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Transaction Details</CardTitle>
          <CardDescription>
            {mode === 'create'
              ? 'A unique transaction number (TRX-000001 format) is generated automatically when you save.'
              : `Transaction ${transaction?.transactionNumber} · edit the fields below and save your changes.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="txn-party">
              Party <span className="text-destructive">*</span>
            </Label>
            <PartyCombobox
              id="txn-party"
              value={partyId}
              selected={selectedParty}
              onChange={(party) => {
                setSelectedParty(party);
                setValue('partyId', party?.id ?? '', { shouldValidate: true, shouldDirty: true });
                // Balance previews are only meaningful while creating a new entry.
              }}
              disabled={isSubmitting}
              invalid={Boolean(errors.partyId)}
            />
            {selectedParty && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs">
                <Wallet className="size-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Current balance:</span>
                <BalanceText minor={selectedParty.balanceMinor} className="text-xs" short />
                {projected !== null && (
                  <>
                    <span className="text-muted-foreground">→ After saving:</span>
                    <BalanceText minor={projected} className="text-xs" short />
                  </>
                )}
                {mode === 'edit' && (
                  <span className="text-muted-foreground">(balance already includes this transaction)</span>
                )}
              </div>
            )}
            <FieldError message={errors.partyId?.message} />
            {mode === 'create' && (
              <p className="text-xs text-muted-foreground">
                Only active parties can receive new transactions.{' '}
                <Link href="/parties/new" className="font-medium text-primary hover:underline">
                  Add a new party
                </Link>{' '}
                if it is not listed.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="txn-date">
              Transaction Date <span className="text-destructive">*</span>
            </Label>
            <Input
              id="txn-date"
              type="date"
              aria-invalid={Boolean(errors.transactionDate) || undefined}
              aria-describedby={errors.transactionDate ? 'txn-date-error' : 'txn-date-hint'}
              {...register('transactionDate')}
            />
            <p id="txn-date-hint" className="text-xs text-muted-foreground">
              Stored as a plain date (no time zone shift). Displayed as {formatDateString(entryDate, dateFormat)}.
            </p>
            <FieldError id="txn-date-error" message={errors.transactionDate?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="txn-amount">
              Amount ({currencySymbol}) <span className="text-destructive">*</span>
            </Label>
            <Input
              id="txn-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className={cn(
                'text-right font-semibold tabular-nums',
                isDebit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              )}
              aria-invalid={Boolean(errors.amount) || undefined}
              aria-describedby={errors.amount ? 'txn-amount-error' : 'txn-amount-hint'}
              {...register('amount')}
            />
            <p id="txn-amount-hint" className="text-xs text-muted-foreground">
              Up to 2 decimal places. Must be greater than zero. No negative values.
            </p>
            <FieldError id="txn-amount-error" message={errors.amount?.message} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="txn-description">
              Details <span className="text-destructive">*</span>
            </Label>
            <Input
              id="txn-description"
              placeholder={isDebit ? 'e.g. Invoice #1042 — sale of goods' : 'e.g. Payment received via bank transfer'}
              autoComplete="off"
              aria-invalid={Boolean(errors.description) || undefined}
              aria-describedby={errors.description ? 'txn-description-error' : undefined}
              {...register('description')}
            />
            <FieldError id="txn-description-error" message={errors.description?.message} />
          </div>

          <label className="grid gap-2 text-sm font-medium">
            Narration
            <Input maxLength={500} {...register('narration')} />
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="txn-reference">Reference / Invoice Number</Label>
            <Input
              id="txn-reference"
              placeholder="e.g. INV-1042 or cheque no."
              autoComplete="off"
              aria-invalid={Boolean(errors.referenceNumber) || undefined}
              {...register('referenceNumber')}
            />
            <FieldError message={errors.referenceNumber?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="txn-method">Payment Method</Label>
            <Select
              value={paymentMethod || NO_METHOD}
              onValueChange={(value) =>
                setValue('paymentMethod', value === NO_METHOD ? '' : (value as TransactionFormInput['paymentMethod']), {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
              disabled={isSubmitting}
            >
              <SelectTrigger
                id="txn-method"
                className="w-full"
                aria-invalid={Boolean(errors.paymentMethod) || undefined}
              >
                <SelectValue placeholder="Select method (optional)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_METHOD}>Not specified</SelectItem>
                {PAYMENT_METHODS.map((method) => (
                  <SelectItem key={method.value} value={method.value}>
                    {method.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.paymentMethod?.message} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="txn-notes">Notes</Label>
            <Textarea
              id="txn-notes"
              rows={2}
              placeholder="Optional internal notes about this transaction"
              aria-invalid={Boolean(errors.notes) || undefined}
              {...register('notes')}
            />
            <FieldError message={errors.notes?.message} />
          </div>
        </CardContent>
      </Card>

      {mode === 'create' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs leading-relaxed text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p className="flex items-center gap-1.5">
            <Calculator className="size-3.5 shrink-0" />
            Duplicate submissions are prevented automatically. If the same entry is submitted twice, the original
            transaction is kept and no second record is created.
          </p>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild type="button" variant="outline" disabled={isSubmitting}>
          <Link href={mode === 'edit' && transaction ? `/transactions/${transaction.id}` : '/transactions'}>
            <ArrowLeft className="size-4" /> Cancel
          </Link>
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting}
          className={cn(
            'min-w-44',
            mode === 'create' && (isDebit ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'),
          )}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving…
            </>
          ) : mode === 'create' ? (
            <>
              {isDebit ? <ArrowDownCircle className="size-4" /> : <ArrowUpCircle className="size-4" />}
              Save {isDebit ? 'Debit' : 'Credit'} Entry
            </>
          ) : (
            <>
              <Save className="size-4" /> Update Transaction
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

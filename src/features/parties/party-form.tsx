'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Save, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { ACCOUNT_TYPES, PARTY_STATUSES } from '@/constants';
import { parseAmountToMinor } from '@/lib/money';
import { apiFetch } from '@/lib/client';
import { partyFormSchema, type PartyFormInput, type PartyFormValues } from '@/validations/party';
import { useSettings } from '@/hooks/use-settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { PartyDTO } from '@/types';

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

export function PartyForm({ mode, party }: { mode: 'create' | 'edit'; party?: PartyDTO }) {
  const [details, setDetails] = useState(mode === 'edit');
  const router = useRouter();
  const { currencySymbol } = useSettings();
  const [formError, setFormError] = useState<string | null>(null);

  const defaultValues: PartyFormInput = party
    ? {
        name: party.name,
        accountType: party.accountType,
        phone: party.phone ?? '',
        email: party.email ?? '',
        address: party.address ?? '',
        openingBalance:
          party.openingBalanceMinor === '0' || party.openingBalanceMinor === ''
            ? ''
            : (BigInt(party.openingBalanceMinor) / 100n).toString() +
              '.' +
              (BigInt(party.openingBalanceMinor) % 100n).toString().padStart(2, '0'),
        openingBalanceType: party.openingBalanceType,
        openingBalanceDate: party.openingBalanceDate ?? '',
        notes: party.notes ?? '',
        status: party.status,
      }
    : {
        name: '',
        accountType: 'CUSTOMER',
        phone: '',
        email: '',
        address: '',
        openingBalance: '',
        openingBalanceType: 'DEBIT',
        openingBalanceDate: '',
        notes: '',
        status: 'ACTIVE',
      };

  const {
    register,
    handleSubmit,
    setValue,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PartyFormInput, unknown, PartyFormValues>({
    resolver: zodResolver(partyFormSchema),
    defaultValues,
  });

  const openingBalanceValue = useWatch({ control, name: 'openingBalance' }) ?? '';
  const openingBalanceType = useWatch({ control, name: 'openingBalanceType' });
  const accountType = useWatch({ control, name: 'accountType' });
  const status = useWatch({ control, name: 'status' });
  const parsedOpening = parseAmountToMinor(openingBalanceValue.trim() || '0', { allowZero: true });
  const hasOpening = parsedOpening.ok && parsedOpening.value > 0n;
  const openingDateRequired = hasOpening;

  const onSubmit = async (values: PartyFormValues) => {
    setFormError(null);
    const url = mode === 'create' ? '/api/parties' : `/api/parties/${party?.id}`;
    const result = await apiFetch<PartyDTO>(url, {
      method: mode === 'create' ? 'POST' : 'PATCH',
      body: JSON.stringify(values),
    });
    if (!result.ok) {
      setFormError(result.message);
      if (result.fieldErrors) {
        let matched = false;
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (field in defaultValues) {
            setError(field as keyof PartyFormInput, { type: 'server', message: messages[0] });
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
        ? `Party ${result.data.partyCode} created successfully.`
        : `Party ${result.data.partyCode} updated successfully.`,
    );
    router.push(!details ? `/ledger/${result.data.id}` : `/parties/${result.data.id}`);
    router.refresh();
  };

  if (!details)
    return (
      <form onSubmit={handleSubmit(onSubmit)} className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
        <Label htmlFor="party-name">Party name</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="party-name"
            autoFocus
            placeholder="e.g. Ahmed Traders"
            {...register('name')}
            disabled={isSubmitting}
          />
          <Button disabled={isSubmitting} type="submit">
            <UserPlus />
            {isSubmitting ? 'Saving...' : 'Save & Open Ledger'}
          </Button>
        </div>
        <FieldError message={errors.name?.message || formError || undefined} />
        <button
          type="button"
          className="text-sm text-primary hover:underline"
          disabled={isSubmitting}
          onClick={() => setDetails(true)}
        >
          More details & opening balance
        </button>
      </form>
    );
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && (
        <Alert variant="destructive">
          <AlertTitle>Could not save party</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      {errors.root?.message && (
        <Alert variant="destructive">
          <AlertTitle>Please review the form</AlertTitle>
          <AlertDescription>{errors.root.message}</AlertDescription>
        </Alert>
      )}

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Party Information</CardTitle>
          <CardDescription>
            {mode === 'create'
              ? 'The Party ID (PTY-000001 format) is generated automatically and assigned when you save.'
              : `Party ID ${party?.partyCode} · created ${party?.createdAt ? new Date(party.createdAt).toLocaleDateString() : ''}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="party-name">
              Party Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="party-name"
              placeholder="e.g. Ahmed Traders"
              autoComplete="off"
              aria-invalid={Boolean(errors.name) || undefined}
              aria-describedby={errors.name ? 'party-name-error' : undefined}
              {...register('name')}
            />
            <FieldError id="party-name-error" message={errors.name?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-account-type">
              Account Type <span className="text-destructive">*</span>
            </Label>
            <Select
              value={accountType}
              onValueChange={(value) =>
                setValue('accountType', value as PartyFormInput['accountType'], { shouldValidate: true })
              }
            >
              <SelectTrigger
                id="party-account-type"
                className="w-full"
                aria-invalid={Boolean(errors.accountType) || undefined}
              >
                <SelectValue placeholder="Select account type" />
              </SelectTrigger>
              <SelectContent>
                {ACCOUNT_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.accountType?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-status">
              Status <span className="text-destructive">*</span>
            </Label>
            <Select
              value={status}
              onValueChange={(value) => setValue('status', value as PartyFormInput['status'], { shouldValidate: true })}
            >
              <SelectTrigger id="party-status" className="w-full" aria-invalid={Boolean(errors.status) || undefined}>
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent>
                {PARTY_STATUSES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Archived parties keep their history but cannot receive new transactions.
            </p>
            <FieldError message={errors.status?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-phone">Phone Number</Label>
            <Input
              id="party-phone"
              type="tel"
              placeholder="e.g. +92 300 1234567"
              aria-invalid={Boolean(errors.phone) || undefined}
              aria-describedby={errors.phone ? 'party-phone-error' : undefined}
              {...register('phone')}
            />
            <FieldError id="party-phone-error" message={errors.phone?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-email">Email Address</Label>
            <Input
              id="party-email"
              type="email"
              placeholder="e.g. accounts@example.com"
              autoComplete="off"
              aria-invalid={Boolean(errors.email) || undefined}
              aria-describedby={errors.email ? 'party-email-error' : undefined}
              {...register('email')}
            />
            <FieldError id="party-email-error" message={errors.email?.message} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="party-address">Address</Label>
            <Textarea
              id="party-address"
              rows={2}
              placeholder="Street, area, city"
              aria-invalid={Boolean(errors.address) || undefined}
              {...register('address')}
            />
            <FieldError message={errors.address?.message} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="party-notes">Notes</Label>
            <Textarea
              id="party-notes"
              rows={2}
              placeholder="Any additional details about this party"
              aria-invalid={Boolean(errors.notes) || undefined}
              {...register('notes')}
            />
            <FieldError message={errors.notes?.message} />
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Opening Balance</CardTitle>
          <CardDescription>
            Leave the opening balance blank or zero if the party starts settled. Debit opening balances are receivable
            from the party; credit opening balances are payable to the party. Current balances are always calculated
            from the opening balance and valid transactions.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="party-opening-balance">Opening Balance ({currencySymbol})</Label>
            <Input
              id="party-opening-balance"
              inputMode="decimal"
              placeholder="0.00"
              autoComplete="off"
              aria-invalid={Boolean(errors.openingBalance) || undefined}
              aria-describedby={errors.openingBalance ? 'party-opening-balance-error' : 'party-opening-balance-hint'}
              {...register('openingBalance')}
            />
            <p id="party-opening-balance-hint" className="text-xs text-muted-foreground">
              Up to 2 decimal places. No negative values.
            </p>
            <FieldError id="party-opening-balance-error" message={errors.openingBalance?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-opening-type">
              Opening Balance Type <span className="text-destructive">*</span>
            </Label>
            <Select
              value={openingBalanceType}
              onValueChange={(value) =>
                setValue('openingBalanceType', value as PartyFormInput['openingBalanceType'], { shouldValidate: true })
              }
            >
              <SelectTrigger id="party-opening-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEBIT">Debit (Receivable — party owes you)</SelectItem>
                <SelectItem value="CREDIT">Credit (Payable — you owe party)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {hasOpening
                ? openingBalanceType === 'CREDIT'
                  ? 'Negative opening balance (Payable).'
                  : 'Positive opening balance (Receivable).'
                : 'Only applies when the opening balance is greater than zero.'}
            </p>
            <FieldError message={errors.openingBalanceType?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="party-opening-date">
              Opening Balance Date{openingDateRequired && <span className="text-destructive"> *</span>}
            </Label>
            <Input
              id="party-opening-date"
              type="date"
              aria-required={openingDateRequired}
              aria-invalid={Boolean(errors.openingBalanceDate) || undefined}
              aria-describedby={errors.openingBalanceDate ? 'party-opening-date-error' : undefined}
              {...register('openingBalanceDate')}
            />
            <p className="text-xs text-muted-foreground">
              Required for a non-zero opening balance. Transactions dated before this date are not allowed.
            </p>
            <FieldError id="party-opening-date-error" message={errors.openingBalanceDate?.message} />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild type="button" variant="outline" disabled={isSubmitting}>
          <Link href={mode === 'edit' && party ? `/parties/${party.id}` : '/parties'}>
            <ArrowLeft className="size-4" /> Cancel
          </Link>
        </Button>
        <Button type="submit" disabled={isSubmitting} className="min-w-40">
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving…
            </>
          ) : mode === 'create' ? (
            <>
              <UserPlus className="size-4" /> Save Party
            </>
          ) : (
            <>
              <Save className="size-4" /> Update Party
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

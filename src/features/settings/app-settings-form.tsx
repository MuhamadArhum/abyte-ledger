'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTheme } from 'next-themes';
import { CalendarCog, Loader2, Save, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { DATE_FORMATS, MONTHS, THEMES, TIMEZONES, type DateFormat, type ThemeSetting } from '@/constants';
import { apiFetch } from '@/lib/client';
import { useSettings } from '@/hooks/use-settings';
import { settingsUpdateSchema, type SettingsUpdateInput, type SettingsUpdateValues } from '@/validations/settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { SettingsDTO } from '@/types';

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

export function AppSettingsForm({ settings }: { settings: SettingsDTO }) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const { applySettings } = useSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const [currencyConfirm, setCurrencyConfirm] = useState<SettingsUpdateValues | null>(null);
  const [confirming, setConfirming] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SettingsUpdateInput, unknown, SettingsUpdateValues>({
    resolver: zodResolver(settingsUpdateSchema),
    defaultValues: {
      companyName: settings.companyName,
      phone: settings.phone ?? '',
      email: settings.email ?? '',
      address: settings.address ?? '',
      currency: settings.currency,
      currencySymbol: settings.currencySymbol,
      dateFormat: settings.dateFormat,
      timezone: settings.timezone,
      financialYearStartMonth: settings.financialYearStartMonth,
      theme: settings.theme,
    },
  });

  const syncDefaults = () => ({
    companyName: settings.companyName,
    phone: settings.phone ?? '',
    email: settings.email ?? '',
    address: settings.address ?? '',
    currency: settings.currency,
    currencySymbol: settings.currencySymbol,
    dateFormat: settings.dateFormat,
    timezone: settings.timezone,
    financialYearStartMonth: settings.financialYearStartMonth,
    theme: settings.theme,
  });

  useEffect(() => {
    reset(syncDefaults());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.updatedAt]);

  const dateFormat = useWatch({ control, name: 'dateFormat' }) as DateFormat;
  const timezone = useWatch({ control, name: 'timezone' });
  const theme = useWatch({ control, name: 'theme' }) as ThemeSetting;
  const fyMonth = useWatch({ control, name: 'financialYearStartMonth' });

  const applyResult = (data: SettingsDTO) => {
    applySettings({
      companyName: data.companyName,
      companyLogo: data.companyLogo,
      currency: data.currency,
      currencySymbol: data.currencySymbol,
      dateFormat: data.dateFormat,
      timezone: data.timezone,
      theme: data.theme,
    });
    setTheme(data.theme === 'DARK' ? 'dark' : data.theme === 'LIGHT' ? 'light' : 'system');
    toast.success('Application settings saved.');
    router.refresh();
  };

  const submitValues = async (values: SettingsUpdateValues, confirmCurrencyChange = false) => {
    setFormError(null);
    const result = await apiFetch<SettingsDTO>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ ...values, confirmCurrencyChange: confirmCurrencyChange || undefined }),
    });
    if (!result.ok) {
      if (result.code === 'CURRENCY_CHANGE_REQUIRES_CONFIRMATION') {
        setCurrencyConfirm(values);
        return;
      }
      setFormError(result.message);
      if (result.fieldErrors) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (
            [
              'companyName',
              'phone',
              'email',
              'address',
              'currency',
              'currencySymbol',
              'dateFormat',
              'timezone',
              'financialYearStartMonth',
              'theme',
            ].includes(field)
          ) {
            setError(field as keyof SettingsUpdateInput, { type: 'server', message: messages[0] });
          }
        }
      }
      return;
    }
    setCurrencyConfirm(null);
    applyResult(result.data);
  };

  const onSubmit = async (values: SettingsUpdateValues) => {
    await submitValues(values, false);
  };

  const confirmCurrency = async () => {
    if (!currencyConfirm) return;
    setConfirming(true);
    try {
      await submitValues(currencyConfirm, true);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4 text-primary" /> Application Settings
          </CardTitle>
          <CardDescription>
            Currency display, date format, time zone, financial year and theme. All amounts are stored as integer minor
            units and formatted centrally.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {formError && (
              <Alert variant="destructive">
                <AlertTitle>Could not save settings</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="settings-currency">Currency Code</Label>
                <Input
                  id="settings-currency"
                  placeholder="PKR"
                  maxLength={3}
                  autoComplete="off"
                  className="uppercase"
                  aria-invalid={Boolean(errors.currency) || undefined}
                  {...register('currency')}
                />
                <p className="text-xs text-muted-foreground">3-letter ISO code, e.g. PKR, USD, AED.</p>
                <FieldError message={errors.currency?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-currency-symbol">Currency Symbol</Label>
                <Input
                  id="settings-currency-symbol"
                  placeholder="Rs."
                  maxLength={6}
                  autoComplete="off"
                  aria-invalid={Boolean(errors.currencySymbol) || undefined}
                  {...register('currencySymbol')}
                />
                <p className="text-xs text-muted-foreground">Displayed before every amount.</p>
                <FieldError message={errors.currencySymbol?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-date-format">Date Format</Label>
                <Select
                  value={dateFormat}
                  onValueChange={(v) =>
                    setValue('dateFormat', v as SettingsUpdateInput['dateFormat'], {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                  }
                >
                  <SelectTrigger id="settings-date-format" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_FORMATS.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.dateFormat?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-timezone">Time Zone</Label>
                <Select
                  value={timezone}
                  onValueChange={(v) => setValue('timezone', v, { shouldValidate: true, shouldDirty: true })}
                >
                  <SelectTrigger id="settings-timezone" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Used for “today’s” date, timestamps and backup filenames.
                </p>
                <FieldError message={errors.timezone?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-fy-month" className="flex items-center gap-1.5">
                  <CalendarCog className="size-3.5" /> Financial Year Start Month
                </Label>
                <Select
                  value={String(fyMonth)}
                  onValueChange={(v) =>
                    setValue('financialYearStartMonth', Number(v), { shouldValidate: true, shouldDirty: true })
                  }
                >
                  <SelectTrigger id="settings-fy-month" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTHS.map((m) => (
                      <SelectItem key={m.value} value={String(m.value)}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Used by the “This Year” / “This FY” presets. Default is July.
                </p>
                <FieldError message={errors.financialYearStartMonth?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-theme">Application Theme</Label>
                <Select
                  value={theme}
                  onValueChange={(v) =>
                    setValue('theme', v as SettingsUpdateInput['theme'], { shouldValidate: true, shouldDirty: true })
                  }
                >
                  <SelectTrigger id="settings-theme" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {THEMES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Saved to the database and applied across devices.</p>
                <FieldError message={errors.theme?.message} />
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
              Changing the currency code or symbol only changes how amounts are{' '}
              <span className="font-semibold text-foreground">displayed</span> — existing amounts are never converted.
              If financial records exist, you will be asked to confirm this explicitly. All stored values remain exact
              integer minor units (paisa) using BigInt arithmetic.
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isSubmitting || confirming} className="min-w-40">
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Saving…
                  </>
                ) : (
                  <>
                    <Save className="size-4" /> Save Application Settings
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={currencyConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !confirming) setCurrencyConfirm(null);
        }}
        title="Change currency display?"
        description={
          <span className="block space-y-2">
            <span className="block">
              Financial records already exist. Changing the currency code or symbol only changes how existing and future
              amounts are displayed — it does <span className="font-semibold text-foreground">not</span> convert any
              stored balances or transactions.
            </span>
            {currencyConfirm && (
              <span className="block rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs">
                {settings.currency} ({settings.currencySymbol}) → {currencyConfirm.currency} (
                {currencyConfirm.currencySymbol})
              </span>
            )}
            <span className="block">Do you want to continue?</span>
          </span>
        }
        confirmLabel={confirming ? 'Saving…' : 'Confirm Currency Change'}
        isPending={confirming}
        onConfirm={confirmCurrency}
      />
    </>
  );
}

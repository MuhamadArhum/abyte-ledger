'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/client';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { SettingsDTO } from '@/types';

const companyInfoSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(1, 'Company name is required.')
    .max(120, 'Company name must be 120 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .max(30, 'Phone number must be 30 characters or fewer.')
    .regex(/^[0-9+\-().\s]*$/, 'Enter a valid phone number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]),
  address: z.string().trim().max(300, 'Address must be 300 characters or fewer.'),
});

type CompanyInfoInput = z.input<typeof companyInfoSchema>;
type CompanyInfoValues = z.output<typeof companyInfoSchema>;

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

export function CompanyInfoForm({ settings }: { settings: SettingsDTO }) {
  const router = useRouter();
  const { applySettings } = useSettings();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CompanyInfoInput, unknown, CompanyInfoValues>({
    resolver: zodResolver(companyInfoSchema),
    defaultValues: {
      companyName: settings.companyName,
      phone: settings.phone ?? '',
      email: settings.email ?? '',
      address: settings.address ?? '',
    },
  });

  useEffect(() => {
    reset({
      companyName: settings.companyName,
      phone: settings.phone ?? '',
      email: settings.email ?? '',
      address: settings.address ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.updatedAt]);

  const onSubmit = async (values: CompanyInfoValues) => {
    setFormError(null);
    const result = await apiFetch<SettingsDTO>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        companyName: values.companyName,
        phone: values.phone,
        email: values.email,
        address: values.address,
        currency: settings.currency,
        currencySymbol: settings.currencySymbol,
        dateFormat: settings.dateFormat,
        timezone: settings.timezone,
        financialYearStartMonth: settings.financialYearStartMonth,
        theme: settings.theme,
      }),
    });
    if (!result.ok) {
      setFormError(result.message);
      if (result.fieldErrors) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (field === 'companyName' || field === 'phone' || field === 'email' || field === 'address') {
            setError(field, { type: 'server', message: messages[0] });
          }
        }
      }
      return;
    }
    applySettings({
      companyName: result.data.companyName,
      companyLogo: result.data.companyLogo,
    });
    reset({
      companyName: result.data.companyName,
      phone: result.data.phone ?? '',
      email: result.data.email ?? '',
      address: result.data.address ?? '',
    });
    toast.success('Company information saved.');
    router.refresh();
  };

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="size-4 text-primary" /> Company Information
        </CardTitle>
        <CardDescription>
          Shown in the application header, on printed statements and vouchers, and in PDF/Excel report headers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {formError && (
            <Alert variant="destructive">
              <AlertTitle>Could not save company information</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="company-name">
                Company Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="company-name"
                autoComplete="organization"
                aria-invalid={Boolean(errors.companyName) || undefined}
                aria-describedby={errors.companyName ? 'company-name-error' : undefined}
                {...register('companyName')}
              />
              <FieldError id="company-name-error" message={errors.companyName?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="company-phone">Phone Number</Label>
              <Input
                id="company-phone"
                type="tel"
                placeholder="e.g. +92 300 1234567"
                aria-invalid={Boolean(errors.phone) || undefined}
                aria-describedby={errors.phone ? 'company-phone-error' : undefined}
                {...register('phone')}
              />
              <FieldError id="company-phone-error" message={errors.phone?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="company-email">Email Address</Label>
              <Input
                id="company-email"
                type="email"
                placeholder="e.g. accounts@company.com"
                autoComplete="email"
                aria-invalid={Boolean(errors.email) || undefined}
                aria-describedby={errors.email ? 'company-email-error' : undefined}
                {...register('email')}
              />
              <FieldError id="company-email-error" message={errors.email?.message} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="company-address">Address</Label>
              <Textarea
                id="company-address"
                rows={2}
                placeholder="Street, area, city"
                aria-invalid={Boolean(errors.address) || undefined}
                aria-describedby={errors.address ? 'company-address-error' : undefined}
                {...register('address')}
              />
              <FieldError id="company-address-error" message={errors.address?.message} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting} className="min-w-40">
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Saving…
                </>
              ) : (
                <>
                  <Save className="size-4" /> Save Company Info
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

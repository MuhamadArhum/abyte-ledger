'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_LOGO_BYTES } from '@/constants';
import { apiFetch } from '@/lib/client';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { SettingsDTO } from '@/types';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

export function LogoUploader({ settings }: { settings: SettingsDTO }) {
  const router = useRouter();
  const { applySettings } = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState<string | null>(settings.companyLogo);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setLogo(settings.companyLogo);
  }, [settings.companyLogo]);

  const onFileSelected = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError('Only PNG, JPEG and WebP images are allowed.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size === 0) {
      setError('The selected file is empty.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError(
        `Logo file is too large (${Math.ceil(file.size / 1024)} KB). Maximum size is ${Math.round(MAX_LOGO_BYTES / 1024)} KB.`,
      );
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('logo', file);
      const res = await apiFetch<SettingsDTO>('/api/settings/logo', { method: 'POST', body: form });
      if (!res.ok) {
        setError(res.fieldErrors?.logo?.[0] ?? res.message);
        toast.error(res.message);
        return;
      }
      setLogo(res.data.companyLogo);
      applySettings({ companyLogo: res.data.companyLogo });
      toast.success('Company logo updated.');
      router.refresh();
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removeLogo = async () => {
    setRemoving(true);
    try {
      const res = await apiFetch<SettingsDTO>('/api/settings/logo', { method: 'DELETE' });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setLogo(null);
      applySettings({ companyLogo: null });
      setConfirmRemove(false);
      toast.success('Company logo removed.');
      router.refresh();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ImageIcon className="size-4 text-primary" /> Company Logo
        </CardTitle>
        <CardDescription>
          Shown in the sidebar header, on printed statements and vouchers, and embedded in PDF and Excel report headers. PNG,
          JPEG or WebP, maximum 300 KB.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="Company logo preview" className="max-h-full max-w-full object-contain p-1.5" />
            ) : (
              <ImageIcon className="size-8 text-muted-foreground" />
            )}
          </div>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {logo
                ? 'A logo is currently saved. Upload a new image to replace it.'
                : 'No logo uploaded yet. Upload an image to brand your statements and reports.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={inputRef}
                id="company-logo-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => onFileSelected(e.target.files?.[0])}
                disabled={uploading || removing}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inputRef.current?.click()}
                disabled={uploading || removing}
              >
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                {uploading ? 'Uploading…' : logo ? 'Replace Logo' : 'Upload Logo'}
              </Button>
              {logo && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmRemove(true)}
                  disabled={uploading || removing}
                >
                  {removing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  Remove Logo
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              The image is stored in the local database as a data URL; no file is written to the public folder.
            </p>
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={(open) => {
          if (!removing) setConfirmRemove(open);
        }}
        title="Remove company logo?"
        description="The logo will no longer appear in the sidebar header, printed statements, PDF reports or Excel exports. You can upload a new logo at any time."
        confirmLabel={removing ? 'Removing…' : 'Remove Logo'}
        tone="destructive"
        isPending={removing}
        onConfirm={removeLogo}
      />
    </Card>
  );
}

'use client';
import { useState } from 'react';
import { LockKeyhole, ArrowRight, Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/shared/brand';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/client';
export function UnlockForm({ setup }: { setup: boolean }) {
  const [action, setAction] = useState<'open' | 'create' | 'setup'>('open');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function select(mode: typeof action) {
    setError('');
    setAction(mode);
  }
  const title = action === 'open' ? 'Open company' : action === 'create' ? 'Create company' : 'Protect existing ledger';
  return (
    <main className="min-h-dvh grid place-items-center p-4 bg-slate-100 text-slate-900 [color-scheme:light] [&_input]:border-slate-300 [&_input]:bg-white">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-7 text-2xl font-bold tracking-tight">
          <BrandMark />
          Abyte Ledger
        </div>
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
          <div className="flex gap-1 rounded-lg p-1 bg-slate-100">
            {(['open', 'create'] as const).map((m) => (
              <button
                key={m}
                disabled={busy}
                onClick={() => select(m)}
                className={
                  'flex-1 text-sm py-2 rounded-md font-semibold ' +
                  (action === m ? 'bg-white shadow-sm text-blue-700' : 'text-slate-600')
                }
              >
                {m === 'open' ? 'Open company' : 'New company'}
              </button>
            ))}
          </div>
          <div>
            <h1 className="font-bold text-xl flex items-center gap-2">
              <LockKeyhole className="size-5 text-blue-600" />
              {title}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {action === 'open'
                ? 'Enter your company name and password. Locks after 15 minutes of inactivity.'
                : action === 'create'
                  ? 'Start an empty ledger. Keep your company name and password safe.'
                  : 'Enter the one-time code from data/abyte-ledger.db.private/setup-code.txt on the host computer. Your existing records stay in place.'}
            </p>
          </div>
          <form
            key={action}
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const form = new FormData(e.currentTarget);
              const password = String(form.get('password'));
              if (action !== 'open' && password !== form.get('repeat')) return setError('Passwords do not match.');
              setBusy(true);
              setError('');
              const res = await apiFetch('/api/access', {
                method: 'POST',
                body: JSON.stringify({ action, name: form.get('name'), password, code: form.get('code') ?? '' }),
              });
              if (!res.ok) {
                setError(res.message);
                setBusy(false);
                return;
              }
              new BroadcastChannel('abyte-access').postMessage('changed');
              location.replace('/');
            }}
          >
            <label className="grid gap-2 text-sm font-medium">
              Company name
              <Input name="name" autoComplete="username" required maxLength={120} />
            </label>
            {action === 'setup' && (
              <label className="grid gap-2 text-sm font-medium">
                Setup code
                <Input name="code" autoComplete="off" required />
              </label>
            )}
            <label className="grid gap-2 text-sm font-medium">
              Password
              <Input
                name="password"
                type="password"
                required
                minLength={10}
                maxLength={128}
                autoComplete={action === 'open' ? 'current-password' : 'new-password'}
                placeholder="At least 10 characters"
              />
            </label>
            {action !== 'open' && (
              <label className="grid gap-2 text-sm font-medium">
                Confirm password
                <Input
                  name="repeat"
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <Button className="w-full h-10" disabled={busy}>
              {busy ? (
                <Loader2 className="animate-spin" />
              ) : (
                <>
                  {title}
                  <ArrowRight />
                </>
              )}
            </Button>
          </form>
          {setup && action !== 'setup' && (
            <button disabled={busy} className="text-sm font-medium text-blue-700" onClick={() => select('setup')}>
              Protect existing ledger
            </button>
          )}
        </section>
        <p className="text-center text-xs mt-6 text-slate-500">Developed by AbyteSol</p>
      </div>
    </main>
  );
}

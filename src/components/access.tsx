'use client';
import { useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/client';
import { Button } from '@/components/ui/button';
export function SessionGuard() {
  useEffect(() => {
    if (location.pathname === '/unlock') return;
    const channel = new BroadcastChannel('abyte-access');
    channel.onmessage = () => location.replace('/unlock');
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    let active = false;
    const noteActivity = () => {
      active = true;
    };
    const check = async () => {
      const response = await fetch('/api/access', {
        method: active ? 'POST' : 'GET',
        cache: 'no-store',
        ...(active
          ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'activity' }) }
          : {}),
      }).catch(() => null);
      active = false;
      if (response?.status === 401) location.replace('/unlock');
    };
    document.addEventListener('keydown', noteActivity);
    document.addEventListener('pointerdown', noteActivity);
    window.addEventListener('focus', check);
    const timer = setInterval(check, 30000);
    return () => {
      document.removeEventListener('keydown', noteActivity);
      document.removeEventListener('pointerdown', noteActivity);
      window.removeEventListener('focus', check);
      channel.close();
      clearInterval(timer);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  return null;
}
export function LockButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      aria-label="Lock company"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await apiFetch('/api/access', { method: 'POST', body: JSON.stringify({ action: 'lock' }) });
        if (!res.ok) {
          toast.error(res.message);
          setBusy(false);
          return;
        }
        new BroadcastChannel('abyte-access').postMessage('changed');
        location.replace('/unlock');
      }}
    >
      <LockKeyhole />
      <span className="hidden sm:inline">Lock</span>
    </Button>
  );
}

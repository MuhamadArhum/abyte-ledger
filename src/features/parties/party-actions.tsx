'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/client';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { PartyDTO } from '@/types';

export function PartyActions({ party }: { party: PartyDTO }) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<'archive' | 'restore' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!pendingAction) return;
    setBusy(true);
    try {
      if (pendingAction === 'delete') {
        const res = await apiFetch<{ deleted: boolean }>(`/api/parties/${party.id}`, { method: 'DELETE' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Party ${party.partyCode} deleted.`);
        router.push('/parties');
        router.refresh();
      } else {
        const res = await apiFetch<PartyDTO>(`/api/parties/${party.id}/${pendingAction}`, { method: 'POST' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(
          pendingAction === 'archive'
            ? `Party ${party.partyCode} archived. History and balances are preserved.`
            : `Party ${party.partyCode} restored to active.`,
        );
        setPendingAction(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const copy =
    pendingAction === 'delete'
      ? {
          title: `Delete ${party.name}?`,
          description:
            'This permanently removes the party. Parties with any transactions (including deleted ones) or a non-zero opening balance cannot be deleted — archive them instead. This cannot be undone.',
          confirmLabel: 'Delete Party',
        }
      : pendingAction === 'archive'
        ? {
            title: `Archive ${party.name}?`,
            description:
              'Archived parties cannot receive new transactions, but their full history and balances remain included in reports and ledger totals. You can restore the party later.',
            confirmLabel: 'Archive Party',
          }
        : {
            title: `Restore ${party.name}?`,
            description: 'The party will become active again and can receive new debit and credit entries.',
            confirmLabel: 'Restore Party',
          };

  return (
    <>
      {party.status === 'ACTIVE' ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setPendingAction('archive')}>
          <Archive className="size-4" /> Archive
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setPendingAction('restore')}>
          <ArchiveRestore className="size-4" /> Restore
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => setPendingAction('delete')}
      >
        <Trash2 className="size-4" /> Delete
      </Button>

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPendingAction(null);
        }}
        title={copy.title}
        description={copy.description}
        confirmLabel={busy ? 'Working…' : copy.confirmLabel}
        tone={pendingAction === 'delete' ? 'destructive' : 'primary'}
        isPending={busy}
        onConfirm={run}
      />
      {busy && <Loader2 className="sr-only animate-spin" aria-label="Working" />}
    </>
  );
}

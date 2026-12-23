'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/client';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { TransactionDTO } from '@/types';

export function TransactionActions({ transaction }: { transaction: TransactionDTO }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const isDeleted = transaction.deletedAt !== null;

  const run = async () => {
    setBusy(true);
    try {
      if (isDeleted) {
        const res = await apiFetch<TransactionDTO>(`/api/transactions/${transaction.id}/restore`, { method: 'POST' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Transaction ${transaction.transactionNumber} restored.`);
      } else {
        const res = await apiFetch<TransactionDTO>(`/api/transactions/${transaction.id}`, { method: 'DELETE' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Transaction ${transaction.transactionNumber} deleted. It is excluded from all balances and reports.`);
      }
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {isDeleted ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <RotateCcw className="size-4" /> Restore
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setOpen(true)}
        >
          <Trash2 className="size-4" /> Delete
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title={isDeleted ? `Restore ${transaction.transactionNumber}?` : `Delete ${transaction.transactionNumber}?`}
        description={
          isDeleted
            ? 'The transaction will become active again and be included in all balances, ledgers and reports.'
            : 'The transaction will be soft-deleted: it is kept for audit purposes but excluded from every party balance, ledger, dashboard figure and report. You can restore it later.'
        }
        confirmLabel={isDeleted ? 'Restore Transaction' : 'Delete Transaction'}
        tone={isDeleted ? 'primary' : 'destructive'}
        isPending={busy}
        onConfirm={run}
      />
    </>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PartyCombobox } from '@/components/shared/party-combobox';
import type { PartyOptionDTO } from '@/types';

export function LedgerPicker() {
  const router = useRouter();
  const [party, setParty] = useState<PartyOptionDTO | null>(null);
  const [pending, startTransition] = useTransition();

  const openLedger = () => {
    if (!party) {
      toast.error('Select a party to open its ledger.');
      return;
    }
    startTransition(() => {
      router.push(`/ledger/${party.id}`);
    });
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="w-full sm:max-w-md">
        <PartyCombobox
          value={party?.id ?? ''}
          selected={party}
          includeArchived
          onChange={setParty}
          placeholder="Search and select a party…"
          disabled={pending}
        />
      </div>
      <Button type="button" onClick={openLedger} disabled={pending || !party} className="sm:w-auto">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <BookOpen className="size-4" />}
        Open Ledger
      </Button>
    </div>
  );
}

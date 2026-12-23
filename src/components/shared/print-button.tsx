'use client';

import { useEffect } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Triggers the browser print dialog. Optionally auto-prints once on mount. */
export function PrintControls({
  autoPrint = false,
  label = 'Print',
  className,
}: {
  autoPrint?: boolean;
  label?: string;
  className?: string;
}) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  return (
    <Button type="button" size="sm" onClick={() => window.print()} className={className}>
      <Printer className="size-4" /> {label}
    </Button>
  );
}

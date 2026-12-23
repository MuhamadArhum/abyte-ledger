import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/shared/brand';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-card p-8 text-center">
        <div className="flex justify-center">
          <BrandMark className="size-11" />
        </div>
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <FileQuestion className="size-6" />
        </span>
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">404 — Page not found</p>
          <h1 className="text-xl font-bold">We couldn’t find that page</h1>
          <p className="text-sm text-muted-foreground">
            The record or page you are looking for does not exist or may have been removed.
          </p>
        </div>
        <Button asChild>
          <Link href="/">Return to Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}

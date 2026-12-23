import Link from 'next/link';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type QueryValue = string | number | undefined | null;

export function buildUrl(basePath: string, params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function Pagination({
  basePath,
  params = {},
  page,
  totalPages,
  total,
  pageSize,
  className,
}: {
  basePath: string;
  params?: Record<string, QueryValue>;
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  className?: string;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const href = (target: number) => buildUrl(basePath, { ...params, page: target > 1 ? target : undefined });
  return (
    <div className={cn('flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between', className)}>
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-medium text-foreground">{from}</span>–
        <span className="font-medium text-foreground">{to}</span> of{' '}
        <span className="font-medium text-foreground">{total}</span> {total === 1 ? 'record' : 'records'}
      </p>
      <div className="flex items-center gap-1">
        <Button asChild variant="outline" size="icon-sm" disabled={page <= 1} aria-label="First page" className={page <= 1 ? 'pointer-events-none opacity-50' : ''}>
          <Link href={href(1)}>
            <ChevronsLeft className="size-3.5" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="icon-sm" disabled={page <= 1} aria-label="Previous page" className={page <= 1 ? 'pointer-events-none opacity-50' : ''}>
          <Link href={href(Math.max(1, page - 1))}>
            <ChevronLeft className="size-3.5" />
          </Link>
        </Button>
        <span className="px-2 text-xs font-medium tabular-nums text-muted-foreground">
          Page {page} of {safeTotalPages}
        </span>
        <Button asChild variant="outline" size="icon-sm" disabled={page >= safeTotalPages} aria-label="Next page" className={page >= safeTotalPages ? 'pointer-events-none opacity-50' : ''}>
          <Link href={href(Math.min(safeTotalPages, page + 1))}>
            <ChevronRight className="size-3.5" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="icon-sm" disabled={page >= safeTotalPages} aria-label="Last page" className={page >= safeTotalPages ? 'pointer-events-none opacity-50' : ''}>
          <Link href={href(safeTotalPages)}>
            <ChevronsRight className="size-3.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

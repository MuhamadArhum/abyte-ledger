import Link from 'next/link';
import { BookOpenCheck } from 'lucide-react';
import { APP_NAME, DEVELOPER_NAME, TAGLINE } from '@/constants';
import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-sm',
        className,
      )}
      aria-hidden="true"
    >
      <BookOpenCheck className="size-5" />
    </span>
  );
}

export function Brand({
  collapsed = false,
  className,
  href = '/',
}: {
  collapsed?: boolean;
  className?: string;
  href?: string;
}) {
  return (
    <Link href={href} className={cn('flex items-center gap-2.5', className)} aria-label={`${APP_NAME} home`}>
      <BrandMark />
      {!collapsed && (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-base font-bold tracking-tight text-foreground">{APP_NAME}</span>
          <span className="truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            by {DEVELOPER_NAME}
          </span>
        </span>
      )}
    </Link>
  );
}

export function BrandingFooter({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <div
        className="px-2 py-3 text-center text-[10px] leading-tight text-muted-foreground"
        title={`${TAGLINE} — ${DEVELOPER_NAME}`}
      >
        AS
      </div>
    );
  }
  return (
    <div className="px-5 py-4 text-xs leading-relaxed text-muted-foreground">
      <p>
        Developed by <span className="font-semibold text-foreground">{DEVELOPER_NAME}</span>
      </p>
      <p className="italic">{TAGLINE}</p>
    </div>
  );
}

export { APP_NAME, DEVELOPER_NAME, TAGLINE };

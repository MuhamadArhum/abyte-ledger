'use client';

import { LockButton } from '@/components/access';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Menu, Moon, Plus, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DesktopSidebar, MobileSidebarNav } from '@/components/layout/app-sidebar';

const SEGMENT_LABELS: Record<string, string> = {
  parties: 'Parties',
  new: 'Add New',
  transactions: 'Transactions',
  ledger: 'Party Ledger',
  reports: 'Reports',
  settings: 'Settings',
  edit: 'Edit',
  print: 'Print Voucher',
};

type Crumb = { label: string; href?: string };

function buildCrumbs(pathname: string): Crumb[] {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return [{ label: 'Dashboard' }];
  const crumbs: Crumb[] = [];
  let acc = '';
  segments.forEach((segment, index) => {
    acc += `/${segment}`;
    const isLast = index === segments.length - 1;
    const prev = segments[index - 1];
    if (SEGMENT_LABELS[segment]) {
      crumbs.push({ label: SEGMENT_LABELS[segment], href: isLast ? undefined : acc });
    } else if (prev === 'parties') {
      crumbs.push({ label: 'Party Details', href: isLast ? undefined : acc });
    } else if (prev === 'transactions') {
      crumbs.push({ label: 'Transaction Details', href: isLast ? undefined : acc });
    } else if (prev === 'ledger') {
      crumbs.push({ label: 'Ledger Statement', href: isLast ? undefined : acc });
    } else if (segment.length > 0) {
      crumbs.push({ label: segment, href: isLast ? undefined : acc });
    }
  });
  // Drop a trailing "Add New" on /parties/new in favour of the clearer label.
  return crumbs.map((crumb) => {
    if (crumb.label === 'Add New') return crumb;
    return crumb;
  });
}

function Breadcrumbs() {
  const pathname = usePathname();
  const crumbs = buildCrumbs(pathname);
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex items-center gap-1.5 overflow-hidden text-sm">
        {pathname !== '/' && (
          <li className="hidden shrink-0 sm:block">
            <Link href="/" className="font-medium text-muted-foreground transition-colors hover:text-foreground">
              Dashboard
            </Link>
          </li>
        )}
        {crumbs.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
            {(index > 0 || pathname !== '/') && (
              <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
            )}
            {crumb.href ? (
              <Link
                href={crumb.href}
                className="hidden truncate font-medium text-muted-foreground transition-colors hover:text-foreground sm:block"
              >
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate font-semibold text-foreground" aria-current="page">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === 'dark';
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </Button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('abyte-sidebar-collapsed');
      if (saved === '1') setCollapsed(true);
    } catch {
      // ignore storage failures
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('abyte-sidebar-collapsed', next ? '1' : '0');
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      <DesktopSidebar collapsed={collapsed} onToggle={toggleCollapsed} />

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="w-[280px] gap-0 bg-sidebar p-0 sm:max-w-[280px]"
          aria-describedby={undefined}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation menu</SheetTitle>
            <SheetDescription>Application modules navigation</SheetDescription>
          </SheetHeader>
          <Suspense fallback={null}>
            <MobileSidebarNav onNavigate={() => setMobileOpen(false)} />
          </Suspense>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b bg-card px-3 sm:px-6 print-hide">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open navigation menu"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" />
          </Button>
          <Breadcrumbs />
          <div className="flex shrink-0 items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label="New Entry" size="sm" className="h-9 gap-1.5 px-3">
                  <Plus className="size-4" />
                  <span className="hidden sm:inline">New Entry</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Quick actions</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/parties/new">Add New Party</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/transactions/new?type=DEBIT">Add Debit Entry</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/transactions/new?type=CREDIT">Add Credit Entry</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/reports">View Reports</Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle />
            <LockButton />
          </div>
        </header>

        <main id="main-content" className="flex-1 px-3 py-4 sm:px-5 sm:py-6 lg:px-7">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

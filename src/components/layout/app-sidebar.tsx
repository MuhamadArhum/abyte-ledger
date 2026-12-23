'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  FileBarChart2,
  LayoutDashboard,
  List,
  PlusCircle,
  ReceiptText,
  ScrollText,
  Settings,
  Users,
  ArrowDownCircle,
  ArrowUpCircle,
} from 'lucide-react';
import { Brand, BrandingFooter } from '@/components/shared/brand';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match: (pathname: string, search: URLSearchParams) => boolean;
};

type NavGroup = {
  label?: string;
  items: NavItem[];
};

const isExact = (pathname: string, target: string) => pathname === target;

const groups: NavGroup[] = [
  {
    items: [
      {
        href: '/',
        label: 'Dashboard',
        icon: LayoutDashboard,
        match: (p) => isExact(p, '/'),
      },
    ],
  },
  {
    label: 'Parties',
    items: [
      {
        href: '/parties',
        label: 'All Parties',
        icon: Users,
        match: (p) => p === '/parties' || (p.startsWith('/parties/') && !p.startsWith('/parties/new')),
      },
      {
        href: '/parties/new',
        label: 'Add Party',
        icon: PlusCircle,
        match: (p) => p === '/parties/new',
      },
    ],
  },
  {
    label: 'Transactions',
    items: [
      {
        href: '/transactions',
        label: 'All Transactions',
        icon: List,
        match: (p) => p === '/transactions' || (p.startsWith('/transactions/') && !p.startsWith('/transactions/new')),
      },
      {
        href: '/transactions/new?type=DEBIT',
        label: 'Add Debit',
        icon: ArrowDownCircle,
        match: (p, s) => p === '/transactions/new' && s.get('type') !== 'CREDIT',
      },
      {
        href: '/transactions/new?type=CREDIT',
        label: 'Add Credit',
        icon: ArrowUpCircle,
        match: (p, s) => p === '/transactions/new' && s.get('type') === 'CREDIT',
      },
    ],
  },
  {
    items: [
      {
        href: '/ledger',
        label: 'Party Ledger',
        icon: BookOpen,
        match: (p) => p === '/ledger' || p.startsWith('/ledger/'),
      },
      {
        href: '/reports',
        label: 'Reports',
        icon: FileBarChart2,
        match: (p) => p === '/reports',
      },
      {
        href: '/settings',
        label: 'Settings',
        icon: Settings,
        match: (p) => p === '/settings',
      },
    ],
  },
];

function NavLink({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        active
          ? 'bg-primary text-primary-foreground shadow-sm'
          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        collapsed && 'justify-center px-0',
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }
  return link;
}

export function SidebarNav({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return (
    <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-5" aria-label="Main navigation">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="space-y-1">
          {group.label && !collapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{group.label}</p>
          )}
          {group.label && collapsed && index > 1 && <div className="mx-2 mb-2 border-t border-sidebar-border" />}
          {group.items.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={item.match(pathname, searchParams)}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

export function DesktopSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={cn(
        'hidden shrink-0 flex-col border-r border-sidebar-border app-rail bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex lg:sticky lg:top-0 lg:h-screen print-hide',
        collapsed ? 'w-[68px]' : 'w-56',
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center border-b border-sidebar-border px-3',
          collapsed ? 'justify-center' : 'justify-between',
        )}
      >
        <Brand collapsed={collapsed} />
      </div>
      <SidebarNav collapsed={collapsed} />
      <div className="mt-auto border-t border-sidebar-border">
        <BrandingFooter collapsed={collapsed} />
        <div className={cn('px-2.5 pb-3', collapsed && 'flex justify-center')}>
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-sidebar-border text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {collapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <>
                <ChevronLeft className="size-4" /> Collapse
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}

export function MobileSidebarNav({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="flex h-full flex-col app-rail bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center border-b border-sidebar-border px-4">
        <Brand />
      </div>
      <SidebarNav onNavigate={onNavigate} />
      <div className="mt-auto border-t border-sidebar-border">
        <BrandingFooter />
      </div>
    </div>
  );
}

export const quickLinks = [
  { href: '/parties/new', label: 'Add New Party', icon: Users },
  { href: '/transactions/new?type=DEBIT', label: 'Add Debit Entry', icon: CirclePlus },
  { href: '/transactions/new?type=CREDIT', label: 'Add Credit Entry', icon: ReceiptText },
  { href: '/ledger', label: 'View Party Ledger', icon: ScrollText },
  { href: '/reports', label: 'View Reports', icon: FileBarChart2 },
] as const;

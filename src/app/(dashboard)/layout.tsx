import { privatePage } from '@/lib/company';
import { Providers } from '@/components/providers';
import { AppShell } from '@/components/layout/app-shell';
import { getSettings } from '@/services/settings.service';

// All pages in the dashboard group read live financial data from SQLite and
// must always render on request (never prerender at build time).
export const dynamic = 'force-dynamic';

async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  return (
    <Providers
      initialSettings={{
        companyName: settings.companyName,
        companyLogo: settings.companyLogo,
        currency: settings.currency,
        currencySymbol: settings.currencySymbol,
        dateFormat: settings.dateFormat,
        timezone: settings.timezone,
        theme: settings.theme,
        updatedAt: settings.updatedAt,
      }}
    >
      <AppShell>{children}</AppShell>
    </Providers>
  );
}

export default privatePage(DashboardLayout);

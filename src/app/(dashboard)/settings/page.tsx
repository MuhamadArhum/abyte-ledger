import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import { Database, History, Settings2, Building2 } from 'lucide-react';
import { getSettings } from '@/services/settings.service';
import { getDatabaseInfo } from '@/services/backup.service';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CompanyInfoForm } from '@/features/settings/company-info-form';
import { LogoUploader } from '@/features/settings/logo-uploader';
import { AppSettingsForm } from '@/features/settings/app-settings-form';
import { DataManagement } from '@/features/settings/data-management';
import { ChangeHistoryTable } from '@/features/settings/change-history-table';

export const metadata: Metadata = { title: 'Settings' };

async function SettingsPage() {
  const [settings, databaseInfo] = await Promise.all([getSettings(), getDatabaseInfo()]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Company information, logo, display preferences, backup and restore, database health and change history. Settings are stored in the local database."
      />

      <Tabs defaultValue="company" className="space-y-4">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
          <TabsTrigger value="company" className="gap-1.5 px-3 py-1.5">
            <Building2 className="size-3.5" /> Company &amp; Logo
          </TabsTrigger>
          <TabsTrigger value="preferences" className="gap-1.5 px-3 py-1.5">
            <Settings2 className="size-3.5" /> Preferences
          </TabsTrigger>
          <TabsTrigger value="data" className="gap-1.5 px-3 py-1.5">
            <Database className="size-3.5" /> Data &amp; Backup
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5 px-3 py-1.5">
            <History className="size-3.5" /> Change History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="company" className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
            <CompanyInfoForm settings={settings} />
            <LogoUploader settings={settings} />
          </div>
        </TabsContent>

        <TabsContent value="preferences">
          <AppSettingsForm settings={settings} />
        </TabsContent>

        <TabsContent value="data">
          <DataManagement databaseInfo={databaseInfo} />
        </TabsContent>

        <TabsContent value="history">
          <ChangeHistoryTable />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default privatePage(SettingsPage);

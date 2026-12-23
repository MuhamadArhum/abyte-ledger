import { DEFAULT_SETTINGS, ENTITY_TYPES, HISTORY_ACTIONS } from '@/constants';
import { AppError, conflict, notFound } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import type { SettingsDTO } from '@/types';
import type { SettingsUpdateValues } from '@/validations/settings';
import { recordHistory } from '@/services/history.service';
import type { Settings } from '@/generated/prisma/client';

type SettingsRecord = Settings;

function toDTO(row: SettingsRecord, hasFinancialRecords: boolean): SettingsDTO {
  return {
    id: row.id,
    companyName: row.companyName,
    companyLogo: row.companyLogo,
    phone: row.phone,
    email: row.email,
    address: row.address,
    currency: row.currency,
    currencySymbol: row.currencySymbol,
    dateFormat: row.dateFormat as SettingsDTO['dateFormat'],
    timezone: row.timezone,
    financialYearStartMonth: row.financialYearStartMonth,
    theme: row.theme as SettingsDTO['theme'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    hasFinancialRecords,
  };
}

async function ensureSettingsRow(): Promise<SettingsRecord> {
  return prisma.settings.upsert({
    where: { id: DEFAULT_SETTINGS.id },
    create: {
      id: DEFAULT_SETTINGS.id,
      companyName: DEFAULT_SETTINGS.companyName,
      companyLogo: DEFAULT_SETTINGS.companyLogo,
      phone: DEFAULT_SETTINGS.phone,
      email: DEFAULT_SETTINGS.email,
      address: DEFAULT_SETTINGS.address,
      currency: DEFAULT_SETTINGS.currency,
      currencySymbol: DEFAULT_SETTINGS.currencySymbol,
      dateFormat: DEFAULT_SETTINGS.dateFormat,
      timezone: DEFAULT_SETTINGS.timezone,
      financialYearStartMonth: DEFAULT_SETTINGS.financialYearStartMonth,
      theme: DEFAULT_SETTINGS.theme,
    },
    update: {},
  });
}

export async function hasFinancialRecords(): Promise<boolean> {
  const [partyCount, txnCount] = await Promise.all([prisma.party.count(), prisma.transaction.count()]);
  return partyCount > 0 || txnCount > 0;
}

export async function getSettings(): Promise<SettingsDTO> {
  const [row, financial] = await Promise.all([ensureSettingsRow(), hasFinancialRecords()]);
  return toDTO(row, financial);
}

export async function getSettingsRecord(): Promise<SettingsRecord> {
  return ensureSettingsRow();
}

function settingsAudit(row: SettingsRecord) {
  return {
    companyName: row.companyName,
    phone: row.phone,
    email: row.email,
    address: row.address,
    currency: row.currency,
    currencySymbol: row.currencySymbol,
    dateFormat: row.dateFormat,
    timezone: row.timezone,
    financialYearStartMonth: row.financialYearStartMonth,
    theme: row.theme,
    hasLogo: Boolean(row.companyLogo),
  };
}

export async function updateSettings(input: SettingsUpdateValues): Promise<SettingsDTO> {
  const current = await ensureSettingsRow();
  const normalized = {
    companyName: input.companyName.trim(),
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    address: input.address?.trim() || null,
    currency: input.currency.trim().toUpperCase(),
    currencySymbol: input.currencySymbol.trim(),
    dateFormat: input.dateFormat,
    timezone: input.timezone,
    financialYearStartMonth: input.financialYearStartMonth,
    theme: input.theme,
  };

  const currencyChanged =
    normalized.currency !== current.currency || normalized.currencySymbol !== current.currencySymbol;

  if (currencyChanged) {
    const financial = await hasFinancialRecords();
    if (financial && !input.confirmCurrencyChange) {
      throw conflict(
        'Financial records already exist. Changing the currency or currency symbol only changes how amounts are displayed — existing amounts are not converted. Confirm this change explicitly to continue.',
        'CURRENCY_CHANGE_REQUIRES_CONFIRMATION',
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.settings.update({ where: { id: DEFAULT_SETTINGS.id }, data: normalized });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.SETTINGS,
      entityId: row.id,
      action: HISTORY_ACTIONS.SETTINGS_UPDATE,
      previousData: settingsAudit(current),
      newData: settingsAudit(row),
    });
    return row;
  });

  return toDTO(updated, await hasFinancialRecords());
}

export async function setCompanyLogo(dataUrl: string | null): Promise<SettingsDTO> {
  const current = await ensureSettingsRow();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.settings.update({ where: { id: DEFAULT_SETTINGS.id }, data: { companyLogo: dataUrl } });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.SETTINGS,
      entityId: row.id,
      action: HISTORY_ACTIONS.SETTINGS_UPDATE,
      previousData: { hasLogo: Boolean(current.companyLogo) },
      newData: { hasLogo: Boolean(dataUrl) },
    });
    return row;
  });
  return toDTO(updated, await hasFinancialRecords());
}

export async function requireSettings(): Promise<SettingsDTO> {
  const settings = await getSettings();
  if (!settings) throw notFound('Settings not found.');
  return settings;
}

export { AppError };

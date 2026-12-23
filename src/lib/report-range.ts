import { DASHBOARD_PRESETS } from '@/constants';
import { isValidDateString, resolvePresetRange, type DatePreset } from '@/lib/dates';
import { badRequest } from '@/lib/errors';

export const PRESET_VALUES = DASHBOARD_PRESETS.map((p) => p.value) as [string, ...string[]];

export type DateRangeInput = {
  preset?: string | null;
  startDate?: string | null;
  endDate?: string | null;
};

/** Resolve a preset or custom date range into an inclusive [startDate, endDate]. */
export function resolveDateRangeInput(
  input: DateRangeInput,
  today: string,
  financialYearStartMonth: number,
): { startDate: string; endDate: string; preset: DatePreset } {
  const preset = (input.preset && (PRESET_VALUES as readonly string[]).includes(input.preset) ? input.preset : 'this_month') as DatePreset;
  if (preset === 'custom') {
    const startDate = input.startDate?.trim() ?? '';
    const endDate = input.endDate?.trim() ?? '';
    if (!startDate || !endDate) {
      throw badRequest('Select both a start date and an end date for a custom range.', {
        ...(startDate ? {} : { startDate: ['Start date is required.'] }),
        ...(endDate ? {} : { endDate: ['End date is required.'] }),
      });
    }
    if (!isValidDateString(startDate)) throw badRequest('Enter a valid start date.', { startDate: ['Enter a valid start date.'] });
    if (!isValidDateString(endDate)) throw badRequest('Enter a valid end date.', { endDate: ['Enter a valid end date.'] });
    if (startDate > endDate) throw badRequest('End date cannot be before start date.', { endDate: ['End date cannot be before start date.'] });
    return { startDate, endDate, preset: 'custom' };
  }
  const range = resolvePresetRange(preset, today, financialYearStartMonth);
  return { ...range, preset };
}

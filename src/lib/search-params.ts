import type { z } from 'zod';

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstParam(sp: RawSearchParams | null | undefined, key: string): string | undefined {
  if (!sp) return undefined;
  const value = sp[key];
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

export function toParamRecord(sp: RawSearchParams | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!sp) return out;
  for (const [key, value] of Object.entries(sp)) {
    if (key === 'page' && value === undefined) continue;
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) out[key] = first;
  }
  return out;
}

/**
 * Parse Next.js page searchParams through a Zod schema. Because list/report
 * schemas normalise unknown or malformed parameters to safe defaults, a failed
 * refinement falls back to the schema defaults instead of crashing the page.
 */
export async function resolvePageParams<S extends z.ZodType>(
  searchParams: Promise<RawSearchParams> | RawSearchParams | undefined,
  schema: S,
): Promise<z.output<S>> {
  const resolved = searchParams ? await searchParams : {};
  const obj = toParamRecord(resolved);
  const parsed = schema.safeParse(obj);
  if (parsed.success) return parsed.data;
  const fallback = schema.safeParse({});
  if (fallback.success) return fallback.data;
  return parsed.error ? (undefined as never) : (undefined as never);
}

/** Build a plain record of defined string params for links. */
export function compactParams(params: Record<string, string | number | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    out[key] = String(value);
  }
  return out;
}

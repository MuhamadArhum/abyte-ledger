import { NextResponse, type NextRequest } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { MAX_JSON_BODY_BYTES } from '@/constants';
import { AppError, forbidden, payloadTooLarge } from '@/lib/errors';
import { zodFieldErrors } from '@/validations/common';

export function jsonSuccess<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ success: true, data }, init);
}

function prismaErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return null;
}

/** Convert any error into a consistent, safe JSON error response (no stack traces). */
export function jsonFailure(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
      },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? 'Validation failed.',
          fieldErrors: zodFieldErrors(error),
        },
      },
      { status: 400 },
    );
  }
  const code = prismaErrorCode(error);
  if (code === 'P2025') {
    return NextResponse.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'The requested record was not found.' } },
      { status: 404 },
    );
  }
  if (code === 'P2002') {
    return NextResponse.json(
      { success: false, error: { code: 'CONFLICT', message: 'A record with the same unique value already exists.' } },
      { status: 409 },
    );
  }
  if (code === 'P2003') {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'CONFLICT', message: 'This operation is not allowed because related records exist.' },
      },
      { status: 409 },
    );
  }
  if (
    code === 'P2034' ||
    code === 'SQLITE_BUSY' ||
    (error instanceof Error && /database is locked|SQLITE_BUSY/i.test(error.message))
  ) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'DATABASE_BUSY', message: 'The database is busy. Please try again in a moment.' },
      },
      { status: 503 },
    );
  }
  // Log only a short message — never financial data or stack traces in responses.
  console.error('[api] Unexpected request failure');
  return NextResponse.json(
    {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred while processing the request.' },
    },
    { status: 500 },
  );
}

/** Run a route handler with centralized error handling. */
export async function runApi(handler: () => Promise<NextResponse> | NextResponse): Promise<NextResponse> {
  try {
    return await handler();
  } catch (error) {
    return jsonFailure(error);
  }
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim() || 'unknown';
  return req.headers.get('x-real-ip') ?? 'local';
}

type Bucket = { count: number; resetAt: number };
const globalForRate = globalThis as typeof globalThis & { __abyteRateBuckets?: Map<string, Bucket> };
function buckets(): Map<string, Bucket> {
  if (!globalForRate.__abyteRateBuckets) globalForRate.__abyteRateBuckets = new Map();
  return globalForRate.__abyteRateBuckets;
}

/** Simple in-memory fixed-window rate limiter (single-instance deployment). */
export function rateLimit(req: NextRequest, key: string, limit = 60, windowMs = 60_000): void {
  const store = buckets();
  const now = Date.now();
  if (store.size > 5000) {
    for (const [k, b] of store) {
      if (b.resetAt <= now) store.delete(k);
    }
  }
  const bucketKey = `${key}:${getClientIp(req)}`;
  const existing = store.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    store.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return;
  }
  existing.count += 1;
  if (existing.count > limit) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment and try again.');
  }
}

/**
 * Same-origin protection for state-changing requests (CSRF mitigation for a
 * cookie-less, unauthenticated local application).
 */
export function assertSameOrigin(req: NextRequest): void {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    throw forbidden('Cross-site requests are not allowed.');
  }
  const origin = req.headers.get('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw forbidden('Invalid request origin.');
    }
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
    if (!host || originHost !== host) {
      throw forbidden('Cross-origin requests are not allowed.');
    }
  }
}

/** Enforce the limit even for chunked requests without Content-Length. */
export async function readLimited(req: NextRequest, maxBytes: number) {
  if (Number(req.headers.get('content-length')) > maxBytes) throw payloadTooLarge();
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw payloadTooLarge();
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks, size);
}

/** Parse and validate a JSON request body with a strict size limit. */
export async function readJsonBody<T>(
  req: NextRequest,
  schema: ZodType<T>,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<T> {
  const contentType = (req.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
  }
  const text = (await readLimited(req, maxBytes)).toString('utf8');
  if (!text.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body is required.');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be valid JSON.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Validation failed.', fieldErrors);
  }
  return parsed.data;
}

/** Parse URL query parameters through a Zod schema, returning field errors on failure. */
export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((value, key) => {
    if (!(key in obj)) obj[key] = value;
  });
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid query parameters.',
      fieldErrors,
    );
  }
  return parsed.data;
}

/** Convert a plain object of optional query values into a query string. */
export function toQueryString(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

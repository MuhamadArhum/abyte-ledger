import type { ApiResponse } from '@/types';

export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | {
      ok: false;
      message: string;
      code?: string;
      fieldErrors?: Record<string, string[]>;
      status: number;
    };

/** Client-side JSON fetch helper with consistent API error handling. */
export async function apiFetch<T>(input: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetch(input, {
      ...init,
      headers,
      cache: 'no-store',
    });
    if(response.status===401&&input!=='/api/access')location.replace('/unlock');
    const text = await response.text();
    let json: ApiResponse<T> | null = null;
    if (text) {
      try {
        json = JSON.parse(text) as ApiResponse<T>;
      } catch {
        json = null;
      }
    }
    if (response.ok && json && json.success) {
      return { ok: true, data: json.data, status: response.status };
    }
    if (json && !json.success) {
      return {
        ok: false,
        message: json.error.message,
        code: json.error.code,
        fieldErrors: json.error.fieldErrors,
        status: response.status,
      };
    }
    return {
      ok: false,
      message: response.status === 413 ? 'The request is too large.' : 'The request could not be completed.',
      status: response.status,
    };
  } catch {
    return {
      ok: false,
      message: 'Network error. Please check that the application server is running and try again.',
      status: 0,
    };
  }
}

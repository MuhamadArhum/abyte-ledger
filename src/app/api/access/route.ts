import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { access, cookieName, revoke, sessionId } from '@/lib/company';
import { assertSameOrigin, readJsonBody, runApi, rateLimit } from '@/lib/api';
import { badRequest } from '@/lib/errors';
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('activity') }),
  z.object({ action: z.literal('lock') }),
  z.object({
    action: z.enum(['create', 'setup', 'open']),
    name: z.string().trim().min(1).max(120),
    password: z.string().min(10, 'Use at least 10 characters.').max(128),
    code: z.string().trim().max(100).default(''),
  }),
]);
export async function POST(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    if (!req.headers.get('origin')) throw badRequest('Origin required.');
    const input = await readJsonBody(req, schema, 4096);
    const previous = req.cookies.get(cookieName)?.value;
    if (input.action === 'activity') return new NextResponse(null, { status: sessionId(previous, true) ? 204 : 401 });
    let raw = '';
    if (input.action !== 'lock') {
      rateLimit(req, 'unlock', 15);
      if (input.action === 'create') rateLimit(req, 'new-company', 5, 3600000);
      raw = await access(input.action, input.name, input.password, input.code);
    }
    revoke(previous);
    const response = NextResponse.json({ success: true, data: {} });
    response.cookies.set(cookieName, raw, {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.headers.get('origin')!.startsWith('https://'),
      path: '/',
      ...(raw ? {} : { maxAge: 0 }),
    });
    return response;
  });
}

export async function GET(req: NextRequest) {
  return new NextResponse(null, { status: sessionId(req.cookies.get(cookieName)?.value) ? 204 : 401 });
}

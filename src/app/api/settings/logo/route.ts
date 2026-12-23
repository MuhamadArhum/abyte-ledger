import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { readLimited, assertSameOrigin, jsonSuccess, rateLimit, runApi } from '@/lib/api';
import { MAX_LOGO_BYTES } from '@/constants';
import { badRequest, payloadTooLarge } from '@/lib/errors';
import { setCompanyLogo } from '@/services/settings.service';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp']);

import { detectImageMime } from '@/validations/logo';
async function handlePOST(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'logo-upload', 15);
    const contentType = (req.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('multipart/form-data')) {
      throw badRequest('Upload the logo as multipart form data.');
    }
    const declared = Number(req.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > MAX_LOGO_BYTES + 64 * 1024) {
      throw payloadTooLarge('Logo file is too large. Maximum size is 300 KB.');
    }
    const bytes = await readLimited(req, MAX_LOGO_BYTES + 64 * 1024);
    let form: FormData;
    try {
      form = await new Response(new Uint8Array(bytes), {
        headers: { 'Content-Type': req.headers.get('content-type')! },
      }).formData();
    } catch {
      throw badRequest('Invalid upload request.');
    }
    const file = form.get('logo');
    if (!(file instanceof File)) {
      throw badRequest('Select a logo image file to upload.', { logo: ['Logo file is required.'] });
    }
    if (file.size === 0) {
      throw badRequest('The selected file is empty.', { logo: ['The selected file is empty.'] });
    }
    if (file.size > MAX_LOGO_BYTES) {
      throw payloadTooLarge('Logo file is too large. Maximum size is 300 KB.');
    }
    if (!ALLOWED.has(file.type)) {
      throw badRequest('Unsupported file type. Upload a PNG, JPEG or WebP image.', {
        logo: ['Only PNG, JPEG and WebP images are allowed.'],
      });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > MAX_LOGO_BYTES) {
      throw payloadTooLarge('Logo file is too large. Maximum size is 300 KB.');
    }
    const detected = detectImageMime(buffer);
    if (!detected || detected !== file.type) {
      throw badRequest('The file content does not match a valid PNG, JPEG or WebP image.', {
        logo: ['The uploaded file is not a valid image.'],
      });
    }
    const dataUrl = `data:${detected};base64,${buffer.toString('base64')}`;
    const settings = await setCompanyLogo(dataUrl);
    return jsonSuccess(settings);
  });
}

async function handleDELETE(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'logo-delete', 15);
    const settings = await setCompanyLogo(null);
    return jsonSuccess(settings);
  });
}

export const POST = privateApi(handlePOST);
export const DELETE = privateApi(handleDELETE);

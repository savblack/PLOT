// Validation and request handling for marketing-card-upload.
//
// Alix (CMO agent) needs a way to host social-card JPEGs so Buffer can fetch
// them. The marketing bucket is publicly readable but has no insert policy, so
// only a service-role client can write. This module is the gate in front of
// that write: a dedicated upload secret (not the service-role key), a path
// locked under alix/<YYYY-MM-DD>/, and raster MIME / size / filename checks.
// The function holds the service-role key; callers never see it.
import { constantTimeEqual } from './serviceBearer.ts';

export const BUCKET = 'marketing';
export const MAX_BYTES = 5 * 1024 * 1024;
export const DATE_TZ = 'Australia/Sydney';

const EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

const ALLOWED_TYPES = new Set(Object.keys(EXTENSIONS));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export function hasUploadSecretBearer(req: Request, secret: string): boolean {
  if (!secret) return false;
  const match = (req.headers.get('Authorization') ?? '').match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return constantTimeEqual(match[1].trim(), secret);
}

/** Calendar date in Australia/Sydney, as YYYY-MM-DD. */
export function dateStamp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DATE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) throw new Error('dateStamp failed');
  return `${year}-${month}-${day}`;
}

export function requestedName(req: Request): string {
  const url = new URL(req.url);
  return (url.searchParams.get('name') || req.headers.get('x-filename') || '').trim();
}

/**
 * A single path segment: letters, numbers, dot, underscore, hyphen; an
 * extension that matches contentType; no slashes or `..`.
 */
export function sanitizeFilename(name: string, contentType: string): string | null {
  const allowed = EXTENSIONS[contentType];
  if (!allowed) return null;
  const base = name.trim().split(/[/\\]/).pop() ?? '';
  if (!base || base !== name.trim()) return null;
  if (base.startsWith('.') || base.includes('..')) return null;
  if (!/^[A-Za-z0-9._-]+$/.test(base)) return null;
  if (base.length > 80) return null;
  const lower = base.toLowerCase();
  const ext = allowed.find((e) => lower.endsWith(e));
  if (!ext || lower === ext) return null;
  return base;
}

export function storagePath(filename: string, now: Date = new Date()): string {
  return `alix/${dateStamp(now)}/${filename}`;
}

export function publicUrl(supabaseUrl: string, path: string): string {
  const origin = supabaseUrl.replace(/\/+$/, '');
  return `${origin}/storage/v1/object/public/${BUCKET}/${path}`;
}

export type UploadFn = (path: string, body: Uint8Array, contentType: string) => Promise<void>;

export async function handleMarketingCardUpload(req: Request, deps: {
  secret: string | undefined;
  supabaseUrl: string;
  upload: UploadFn;
  now?: Date;
}): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const secret = deps.secret?.trim() ?? '';
  if (!secret) return json({ error: 'Not configured' }, 500);
  if (!hasUploadSecretBearer(req, secret)) return json({ error: 'Unauthorized' }, 401);

  const contentType = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) return json({ error: 'Unsupported media type' }, 415);

  const filename = sanitizeFilename(requestedName(req), contentType);
  if (!filename) return json({ error: 'Invalid filename' }, 400);

  const body = new Uint8Array(await req.arrayBuffer());
  if (body.byteLength === 0) return json({ error: 'Empty body' }, 400);
  if (body.byteLength > MAX_BYTES) return json({ error: 'File too large' }, 413);

  if (!deps.supabaseUrl) return json({ error: 'Not configured' }, 500);

  const path = storagePath(filename, deps.now);
  try {
    await deps.upload(path, body, contentType);
  } catch {
    return json({ error: 'Upload failed' }, 500);
  }

  return json({ path, url: publicUrl(deps.supabaseUrl, path) });
}

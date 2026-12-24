import { getConfig } from './config.js';

export function edgeFunctionUrl(name, query = {}) {
  const SUPABASE_URL = getConfig().supabaseUrl;
  if (!SUPABASE_URL || !name) return null;

  const url = new URL(
    `/functions/v1/${name}`,
    `${SUPABASE_URL.replace(/\/+$/, '')}/`,
  );

  Object.entries(query).forEach(([key, value]) => {
    if (value !== null && value !== undefined) url.searchParams.set(key, value);
  });

  return url.toString();
}

export async function callAuthenticatedFunction(name, session, body = {}) {
  const url = edgeFunctionUrl(name);
  if (!session || !url) return null;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = text || 'Unknown error';
    let code;
    // Edge functions answer errors as {"error": "..."} — surface the message,
    // not the JSON envelope. Some add a machine-readable `code` (for example
    // `screen_read_only`). It and the HTTP status ride on the Error, so a
    // caller can report the failure (actionFailures.js) without reading the
    // message.
    try {
      const parsed = JSON.parse(text);
      message = parsed?.error || message;
      if (typeof parsed?.code === 'string') code = parsed.code;
    } catch { /* not JSON */ }
    const error = /** @type {Error & { status?: number, code?: string }} */ (new Error(message));
    error.status = res.status;
    if (code) error.code = code;
    throw error;
  }

  return res.json();
}

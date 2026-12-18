// Is this call from one of Plot's own Cloudflare Pages Functions?
//
// og-card and title-page are deployed with verify_jwt = false, so anyone can
// call them at <project>.supabase.co directly, around the Cloudflare cache that
// keeps their cost down (each call is a TMDB request plus a render or a
// database write). The Pages Functions that front them send a shared secret in
// this header; a call without it is refused.
//
// The gate is OFF until PLOT_PAGES_SHARED_SECRET is set on the Supabase project.
// That is deliberate: Supabase and the two Pages projects deploy separately, so
// the callers must be sending the header before the function starts asking for
// it. Set the variable on both Pages projects first, redeploy them, then set it
// here. See "Supabase Functions" in README.md.
//
// title-page/callerSecret.ts is the same file. Functions deploy one folder at a
// time and this folder may not edit _shared, so it is copied; keep them alike.
import { constantTimeEqual } from '../_shared/serviceBearer.ts';

export const CALLER_SECRET_ENV = 'PLOT_PAGES_SHARED_SECRET';
export const CALLER_SECRET_HEADER = 'x-plot-pages-secret';

/**
 * True when the call may proceed: no secret is configured (the gate is off), or
 * the request carries the configured one.
 */
export function callerAllowed(req: Request, secret: string | undefined = Deno.env.get(CALLER_SECRET_ENV)): boolean {
  const expected = (secret ?? '').trim();
  if (!expected) return true;
  const sent = (req.headers.get(CALLER_SECRET_HEADER) ?? '').trim();
  return sent !== '' && constantTimeEqual(sent, expected);
}

export const callerRefused = () =>
  new Response(JSON.stringify({ error: 'Forbidden' }), {
    status: 403,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

// Whose address counts for the signup limit.
//
// A visitor's signup reaches this function through theplot.tv's Pages Function
// (apps/website/functions/api/newsletter.js). That hop is one Cloudflare zone
// calling another, and for those Cloudflare sets `cf-connecting-ip` to one
// fixed address of its own (2a06:98c0:3600::103), not the visitor's. Keyed on
// that header alone, every website signup shared a single bucket of
// RATE_MAX_PER_IP an hour.
//
// The Pages Function already holds PLOT_PAGES_SHARED_SECRET for title-page and
// og-card. When a request carries it, the address the Pages Function read from
// its own `CF-Connecting-IP` is the visitor's and is used. Anyone else is still
// keyed on the platform header, so a direct caller cannot choose its own
// bucket. Unlike callerSecret.ts in title-page, an unset secret here trusts
// nothing: that is the old behaviour, not an open gate.
import { constantTimeEqual } from '../_shared/serviceBearer.ts';

export const CALLER_SECRET_ENV = 'PLOT_PAGES_SHARED_SECRET';
export const CALLER_SECRET_HEADER = 'x-plot-pages-secret';
export const FORWARDED_CLIENT_IP_HEADER = 'x-plot-client-ip';

// An IPv4 or IPv6 literal and nothing else: the value becomes a database key.
const IP_SHAPE = /^[0-9a-fA-F:.]{2,45}$/;

export function clientIp(req: Request, secret: string | undefined = Deno.env.get(CALLER_SECRET_ENV)): string | null {
  const expected = (secret ?? '').trim();
  const sent = (req.headers.get(CALLER_SECRET_HEADER) ?? '').trim();
  if (expected && sent && constantTimeEqual(sent, expected)) {
    const forwarded = (req.headers.get(FORWARDED_CLIENT_IP_HEADER) ?? '').trim();
    if (IP_SHAPE.test(forwarded)) return forwarded;
  }
  return req.headers.get('cf-connecting-ip') || null;
}

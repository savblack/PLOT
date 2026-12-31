/**
 * catalog-cover
 *
 * The cover of an audiobook Plot has not copied into its bucket yet.
 *   GET ?c=<sealed address>  → the image (JPEG, PNG or WebP)
 *
 * catalog-search hands out this address for an audiobook nobody has searched
 * for before, so its cover shows on that first search instead of a blank
 * (Savannah, 31 Dec 2026). The copy into the `catalog-covers` bucket is made
 * by that search after it answers; later searches hand out the bucket's
 * address and never come here.
 *
 * Hardcover's rules (AGENTS.md, "Settled external approvals"): its images may
 * not be linked, only downloaded and served by Plot. That is what this does.
 * The app is given Plot's address and contacts only Plot.
 *
 * verify_jwt is false: an image is loaded by an <img> or an Image view, which
 * sends no sign-in. What keeps it from being a way to fetch anything:
 *   - `c` is sealed by catalog-search with a key only these functions hold
 *     (openPendingCover). An address not made there, or altered, is a 404.
 *   - what it unseals must be an https address on a hardcover.app host, is
 *     fetched without following redirects, must be a JPEG, PNG or WebP of at
 *     most 4 MB, and is sent with nosniff.
 *   - it stops working after seven days.
 * Nothing is read from or written to the database here.
 */
import { downloadCover, openPendingCover } from '../_shared/catalogHardcover.ts';

const plain = (status: number, text: string) => new Response(text, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'Method not allowed');
  const opened = await openPendingCover(new URL(req.url).searchParams.get('c') ?? '');
  if (!opened) return plain(404, 'Not found');
  const cover = await downloadCover(opened.source, 'catalog-cover');
  if (!cover) return plain(404, 'Not found');
  return new Response(req.method === 'HEAD' ? null : new Blob([cover.bytes.slice().buffer], { type: cover.type }), {
    headers: {
      'Content-Type': cover.type,
      'Content-Length': String(cover.bytes.byteLength),
      // The address changes daily and dies in a week, so an app may keep this.
      'Cache-Control': 'public, max-age=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
});

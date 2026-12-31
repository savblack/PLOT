/**
 * The catalog-cover function's whole behaviour, here so it can be tested
 * (the function file only calls Deno.serve). See that file's header for what
 * it is for and why it needs no sign-in.
 */
import { downloadCover, openPendingCover } from './catalogHardcover.ts';

type Cover = { bytes: Uint8Array; type: string };

// One download per cover per worker, however often its address is asked for:
// without this, anyone holding one address could have Plot fetch the same
// image from Hardcover over and over. Small, because a cover is only served
// from here until its copy is in the bucket.
const KEPT_COVERS = 40;
const kept = new Map<string, Cover>();
const loading = new Map<string, Promise<Cover | null>>();

function coverFor(sourceId: string, source: string): Promise<Cover | null> {
  const have = kept.get(sourceId);
  if (have) return Promise.resolve(have);
  let wait = loading.get(sourceId);
  if (!wait) {
    wait = downloadCover(source, 'catalog-cover')
      .then((cover) => {
        if (!cover) return null;
        if (kept.size >= KEPT_COVERS) kept.delete(kept.keys().next().value as string);
        const keep = { bytes: cover.bytes, type: cover.type };
        kept.set(sourceId, keep);
        return keep;
      })
      .finally(() => loading.delete(sourceId));
    loading.set(sourceId, wait);
  }
  return wait;
}

/** Forget every kept cover. For tests. */
export function forgetCovers() {
  kept.clear();
}

const plain = (status: number, text: string, extra: Record<string, string> = {}) => new Response(text, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
});

/** GET ?c=<sealed address> → the image; anything else is refused. Never throws. */
export async function serveCover(req: Request): Promise<Response> {
  // GET only: an image view asks with nothing else, and a HEAD would cost a download to answer honestly.
  if (req.method !== 'GET') return plain(405, 'Method not allowed', { Allow: 'GET' });
  let token = '';
  try {
    token = new URL(req.url).searchParams.get('c') ?? '';
  } catch { /* no address: not found */ }
  const opened = await openPendingCover(token);
  if (!opened) return plain(404, 'Not found');
  const cover = await coverFor(opened.sourceId, opened.source);
  if (!cover) return plain(404, 'Not found');
  return new Response(new Blob([cover.bytes.slice().buffer], { type: cover.type }), {
    headers: {
      'Content-Type': cover.type,
      // The address changes daily and dies in about a week, so an app may keep this.
      'Cache-Control': 'public, max-age=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

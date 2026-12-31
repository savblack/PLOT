/**
 * catalog-cover
 *
 * The cover of an audiobook Plot has not copied into its bucket yet.
 *   GET ?c=<sealed address>  → the image (JPEG, PNG or WebP)
 *
 * The behaviour is in _shared/catalogCover.ts, where it is tested.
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
 *   - it stops working about a week after it was made.
 *   - a worker downloads a given cover once, however often it is asked for.
 * Nothing is read from or written to the database here.
 */
import { serveCover } from '../_shared/catalogCover.ts';

Deno.serve(serveCover);

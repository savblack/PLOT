// Decisions the weekly batch and the daily top-up share.
//
// Social posts need both card crops in `media` before queueing. Guides are
// website articles and never get social cards.
import { POST_TYPES } from './post-types.mjs';

const EARLY = new Set(['copy_ready', 'generated', 'failed']);
const OPEN = new Set(['copy_ready', 'generated', 'failed', 'needs_review', 'approved']);

export const postNeedsCards = (post) => post?.post_type === 'question' || (!!post?.post_type && post.post_type in POST_TYPES);

export const postHasCards = (post) =>
  Array.isArray(post?.media) && post.media.some((m) => m?.portrait_path && m?.landscape_path);

/**
 * Why schedule.mjs must not push this post, or null when it may go to Buffer.
 * A missing card stays `queued` so the next render can fill it. Guides
 * are excluded because they never go to Buffer.
 *
 * @param {object} post
 * @returns {'missing_cards' | null}
 */
export const queueBlockReason = (post) => (
  postNeedsCards(post) && !postHasCards(post) ? 'missing_cards' : null
);

/**
 * What generate.mjs should do with one row.
 *
 * `generate` renders a social card (or finishes a guide without one).
 * `promote` only changes status when cards already exist. `skip` leaves
 * completed rows alone, including approved guides.
 *
 * An approved card post with no media is `generate`, and it stays approved.
 * A row still at needs_review is from before 2026-12-22, when a person had to
 * approve each article. Rendering its cards does not approve it (see
 * nextStatus).
 *
 * @param {object} post
 * @returns {'generate' | 'promote' | 'skip'}
 */
export const renderAction = (post, now = new Date()) => {
  if (!post?.copy || !OPEN.has(post.status)) return 'skip';
  if (post.post_type === 'guide') {
    return EARLY.has(post.status) ? 'generate' : 'skip';
  }
  if (!postNeedsCards(post)) return 'skip';
  if (postHasCards(post)) return EARLY.has(post.status) ? 'promote' : 'skip';
  if (post.post_type === 'question' && (!post.scheduled_for || new Date(post.scheduled_for).getTime() < now.getTime() - 12 * 60 * 60 * 1000)) return 'skip';
  return 'generate';
};

/**
 * Status to write after a successful render.
 *
 * There is no review step (Savannah, 2026-12-22): a post whose copy passed
 * validation and whose cards rendered is approved, so its article appears on
 * /whats-on on its planned day. The automatic gates before this point are the
 * only gates. A piece that fails one never reaches here: rejected copy stays
 * `planned`, a failed render is `failed`, and both are counted in the weekly
 * report instead of being sent to a person.
 *
 * `needs_review` is kept as it is. Nothing writes that status any more, so a
 * row holding it was left unapproved under the old flow, and a late card
 * retry must not publish an article nobody chose to publish.
 */
export const nextStatus = (post) => (post?.status === 'needs_review' ? 'needs_review' : 'approved');

/**
 * How the weekly runner treats `save.mjs`.
 *
 * Exit 1 means some files were rejected and the script itself finished. The
 * posts that saved are `copy_ready` and must still be rendered and queued.
 * The runner fails the workflow afterwards so the rejected copy is visible.
 * Any other non-zero exit is a broken save (database, crash) and must abort
 * before rendering.
 *
 * @param {number | null} status
 * @returns {'continue' | 'continue_and_fail' | 'abort'}
 */
export const saveExitAction = (status) => {
  if (status === 0) return 'continue';
  if (status === 1) return 'continue_and_fail';
  return 'abort';
};

// The cards above Home's feed, and which of them may show.
//
// homeTopCardsAllowed is the older Home's rule (11 Nov 2026): the import card
// first, with the checklist alongside it. Stage B's Home shows one card at a
// time instead (homeTopCard, further down; 22 Dec 2026).
// Pure, so web and mobile decide it the same way.

import { EVENTS } from './analyticsEvents.js';
import { IMPORT_JOBS } from './copy/importJobs.js';
import { importJobActive, importJobFinished, importJobStatusLine, importSourceName } from './importJobs.js';

/**
 * @param {{ importsLoading: boolean }} state
 * @returns {{ checklist: boolean }}
 *   checklist: not until the first read of import jobs is back, so the
 *   import card never pops in above a checklist that is already drawn.
 */
export function homeTopCardsAllowed({ importsLoading }) {
  return { checklist: !importsLoading };
}

/* ── One card at the top of Home (22 Dec 2026) ──
 *
 * Five cards can ask for the top of Home. Only one shows at a time, in this
 * order: an import (running, or finished and not yet seen off), a new
 * member's first week of Premium, "How was [title]?" for something just
 * finished, Finishing touches, then Rate Plot. Each card's own module says
 * whether it is due (importCardJob below, premiumFirstWeek.js,
 * ratePrompt.js rateTitleCardEntry, finishingTouches.js, ratePlot.js); this
 * picks between them.
 *
 * Why the rating card sits where it does: it only asks for a few days after a
 * title is finished, so it goes above the two cards that can wait (Finishing
 * touches, Rate Plot). A new member's first week is a one-off and also short,
 * and someone who finishes something most days would otherwise never see it,
 * so it stays above. An import is about something happening right now. The iPhone's Stage B Home draws the answer. Web's Home has none of
 * the four yet and can read the same rules when it does.
 */


/** @typedef {'import' | 'premiumFirstWeek' | 'rateTitle' | 'finishingTouches' | 'ratePlot'} HomeTopCardId */

/** First that is due wins. */
// TODO(app-hints): the "Make Plot yours" nudge becomes one of a family of
// helpful hints (search for something, import history, rate something, add a
// book or game, turn on reminders, try themes) chosen by a shared core module,
// probably packages/core/appHints.js from branch agent/2026-12-23-theme-trial.
// When it lands, add one 'hint' card here that renders whichever hint it
// returns (one at a time, dismissible), below rateTitle and above
// finishingTouches. Do not hardcode a second copy of that logic here.
export const HOME_TOP_CARD_ORDER = /** @type {const} */ (['import', 'premiumFirstWeek', 'rateTitle', 'finishingTouches', 'ratePlot']);

/**
 * Cards that open Home on its page when Home would otherwise open on the
 * full-screen Up next cards (iPhone), because they are about something
 * happening now and do not stay long: an import while it lasts, and a new
 * member's first week. The others wait on the page. The rating card waits
 * too: someone who finishes something most days would otherwise lose the
 * full-screen cards almost every time they open Plot.
 */
const OPENS_PAGE = new Set(['import', 'premiumFirstWeek']);

/**
 * Which card, if any, this person sees at the top of Home now.
 *
 * @param {{ ready: boolean, due: Partial<Record<HomeTopCardId, boolean>> }} input
 *   ready: the import jobs and every card's stored state have been read.
 *   Until then there is no card, so one never pops in above another.
 *   due: each card's own answer.
 * @returns {{ id: HomeTopCardId, opensPage: boolean } | null}
 */
export function homeTopCard({ ready, due }) {
  if (!ready) return null;
  const id = HOME_TOP_CARD_ORDER.find(card => due?.[card] === true);
  return id ? { id, opensPage: OPENS_PAGE.has(id) } : null;
}

/** Where a running import the person hid is remembered, per account and device. @param {string} userId */
export function importCardHiddenKey(userId) {
  return `plot.homeCards.importHidden.${userId}`;
}

/**
 * The import the card is about: the running one, else the newest finished one
 * not yet seen off. A cancelled import gets no card (the person cancelled it,
 * so there is nothing to tell them), and neither does a running one they hid
 * on this device; its result still shows when it finishes.
 *
 * @param {{ jobs?: any[], current?: any }} imports from useImportJobs
 * @param {{ hiddenRunningId?: string | null }} [options]
 * @returns {any | null}
 */
export function importCardJob({ jobs = [], current = null } = {}, { hiddenRunningId = null } = {}) {
  if (current && importJobActive(current) && current.id !== hiddenRunningId) return current;
  return (jobs || []).find(job => importJobFinished(job) && job.status !== 'cancelled' && !job.seen_at) || null;
}

/**
 * What the import card says. Progress is the worker's own count and is null
 * when there is none yet: the card then shows that it is working, never a
 * made-up figure.
 *
 * @param {any} job from importCardJob
 * @param {any[]} [queued] what waits behind a running job
 * @returns {{
 *   state: 'running' | 'done' | 'review' | 'failed',
 *   source: string,
 *   title: string,
 *   line: string,
 *   note: string | null,
 *   progress: { done: number, total: number, fraction: number } | null,
 *   action: 'library' | 'review' | 'retry' | null,
 * }}
 */
export function importCardView(job, queued = []) {
  const C = IMPORT_JOBS.topCard;
  const name = importSourceName(job.source);
  if (importJobActive(job)) {
    const total = Math.max(0, Number(job.progress_total) || 0);
    const done = Math.min(total, Math.max(0, Number(job.progress_done) || 0));
    const next = queued.length ? IMPORT_JOBS.card.thenNext(importSourceName(queued[0].source)) : null;
    return {
      state: 'running',
      source: job.source,
      title: C.runningTitle(name),
      line: [importJobStatusLine(job), next].filter(Boolean).join(' · '),
      note: C.runningNote,
      progress: total > 0 ? { done, total, fraction: done / total } : null,
      action: null,
    };
  }
  if (job.status === 'failed') {
    return { state: 'failed', source: job.source, title: C.failedTitle(name), line: importJobStatusLine(job), note: C.failedNext, progress: null, action: 'retry' };
  }
  const review = Number(job.review_count) > 0;
  return {
    state: review ? 'review' : 'done',
    source: job.source,
    title: review ? C.reviewTitle(name) : C.doneTitle(name),
    line: importJobStatusLine(job),
    note: null,
    progress: null,
    action: review ? 'review' : 'library',
  };
}

const CARD_EVENT_NAMES = { import: 'import', ratePlot: 'rate_plot', rateTitle: 'rate_title' };

/**
 * The one analytics event for a tap on a top card. Finishing touches and the
 * first week keep the events they have always sent; the import card, Rate
 * Plot and the rating card share home_card_action. The rating card sends only
 * `dismissed` here: a star is the ordinary rating save, which sends
 * rating_set from useHistory.js like every other rating.
 *
 * @param {{ card: HomeTopCardId, action: 'opened' | 'dismissed', step?: string, state?: string }} input
 *   step: which row of a checklist card was opened. state: the import
 *   card's state (running, done, review, failed).
 * @returns {{ event: string, props: Record<string, string> }}
 */
export function homeCardEvent({ card, action, step, state }) {
  if (card === 'finishingTouches') {
    return action === 'opened'
      ? { event: EVENTS.FINISHING_TOUCH_OPENED, props: { step: String(step) } }
      : { event: EVENTS.FINISHING_TOUCHES_HIDDEN, props: {} };
  }
  if (card === 'premiumFirstWeek') {
    return action === 'opened'
      ? { event: EVENTS.PREMIUM_FIRST_WEEK_OPENED, props: { step: String(step) } }
      : { event: EVENTS.PREMIUM_FIRST_WEEK_HIDDEN, props: {} };
  }
  return {
    event: EVENTS.HOME_CARD_ACTION,
    props: { card: CARD_EVENT_NAMES[card] ?? 'import', action, ...(state ? { state } : {}) },
  };
}

/**
 * Send it. `track` is the app's analytics function, as in useForYou.js.
 * @param {(event: string, props?: Record<string, string>) => void} track
 * @param {Parameters<typeof homeCardEvent>[0]} input
 */
export function reportHomeCardAction(track, input) {
  const { event, props } = homeCardEvent(input);
  track(event, props);
}

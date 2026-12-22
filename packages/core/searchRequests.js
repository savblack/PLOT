/**
 * Describe search: the free daily allowance and the record of what was asked.
 *
 * The database is the authority (20261221180000): record_search_request()
 * counts a typed request against the account's day and keeps the words, and
 * refuses when the day's allowance is spent. Free gets 5 a day on iPhone and
 * 3 on web, counted apart; Premium, and an account inside its 14 days of
 * everything, is not limited (Savannah, 21 Dec 2026). A request Plot could not
 * understand is kept, and never uses the allowance.
 *
 * What was typed is kept for 90 days, then deleted (the same migration).
 *
 * Nothing here draws a screen or fires an event. describeSearch.js is the one
 * path that reads a sentence, records it and counts it, for both apps.
 */
import { supabase } from './supabase.js';

/** @typedef {'ios'|'web'} SearchPlatform */

/**
 * The free allowance per platform. Shown in copy before the database has
 * answered; the database's own figure wins once it has.
 * @type {Record<SearchPlatform, number>}
 */
export const SEARCH_FREE_LIMITS = Object.freeze({ ios: 5, web: 3 });

/**
 * @typedef {object} SearchAllowance
 * @property {number} used Understood requests counted today.
 * @property {number|null} limit Today's allowance, or null when not limited.
 * @property {boolean} unlimited Premium, or inside the 14 days of everything.
 */

/**
 * @typedef {SearchAllowance & {
 *   allowed: boolean,
 *   id: string|null,
 *   threadId: string|null,
 * }} SearchAdmission  `allowed` false means the allowance is spent and nothing was recorded.
 */

/**
 * A database answer as a plain allowance. Anything malformed reads as "none
 * used, the platform's free limit", so a bad answer can never look unlimited.
 * @param {any} data
 * @param {SearchPlatform} platform
 * @returns {SearchAllowance}
 */
export function readSearchAllowance(data, platform) {
  const unlimited = data?.unlimited === true;
  const used = Number.isInteger(data?.used) && data.used >= 0 ? data.used : 0;
  const limit = unlimited ? null : (Number.isInteger(data?.limit) && data.limit >= 0 ? data.limit : SEARCH_FREE_LIMITS[platform]);
  return { used, limit, unlimited };
}

/**
 * How many searches are left today, or null when not limited.
 * @param {SearchAllowance} allowance
 * @returns {number|null}
 */
export function searchesLeft(allowance) {
  if (allowance.unlimited || allowance.limit == null) return null;
  return Math.max(0, allowance.limit - allowance.used);
}

/**
 * Where the signed-in person stands today.
 * @param {SearchPlatform} platform
 * @returns {Promise<{ allowance: SearchAllowance|null, error: any }>}
 */
export async function fetchSearchAllowance(platform) {
  const { data, error } = await supabase.rpc('search_allowance', { p_platform: platform });
  if (error) return { allowance: null, error };
  return { allowance: readSearchAllowance(data, platform), error: null };
}

/**
 * Record one typed request and learn whether it may run.
 * @param {{
 *   platform: SearchPlatform,
 *   text: string,
 *   understood: boolean,
 *   options?: object|null,
 *   usedModel?: boolean,
 *   threadId?: string|null,
 * }} request  `options` is what the request was read as; `threadId` joins a follow-up to its conversation.
 * @returns {Promise<{ admission: SearchAdmission|null, error: any }>}
 */
export async function recordSearchRequest({ platform, text, understood, options = null, usedModel = false, threadId = null }) {
  const { data, error } = await supabase.rpc('record_search_request', {
    p_platform: platform,
    p_text: text,
    p_understood: understood,
    p_options: understood ? options : null,
    p_used_model: usedModel,
    p_thread_id: threadId,
  });
  if (error) return { admission: null, error };
  return {
    admission: {
      ...readSearchAllowance(data, platform),
      // Only an explicit yes runs a search.
      allowed: data?.allowed === true,
      id: typeof data?.id === 'string' ? data.id : null,
      threadId: typeof data?.thread_id === 'string' ? data.thread_id : null,
    },
    error: null,
  };
}

/** How many past searches the Premium list under the box shows. */
export const SEARCH_HISTORY_SHOWN = 6;

/**
 * Past searches as the list shows them: newest first, each wording once
 * (whatever its capitals), cut to `max`.
 * @param {Array<{ request_text?: unknown }>|null|undefined} rows newest first
 * @param {number} [max]
 * @returns {string[]}
 */
export function recentSearchTexts(rows, max = SEARCH_HISTORY_SHOWN) {
  const seen = new Set();
  const out = [];
  for (const row of rows ?? []) {
    const text = typeof row?.request_text === 'string' ? row.request_text.trim() : '';
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * The signed-in person's own understood searches, newest first. The database
 * returns only their rows, and none older than 90 days. One small read, made
 * once when a Premium account opens the box.
 * @returns {Promise<{ texts: string[], error: any }>}
 */
export async function fetchSearchHistory() {
  const { data, error } = await supabase
    .from('search_requests')
    .select('request_text, created_at')
    .eq('understood', true)
    .order('created_at', { ascending: false })
    .limit(SEARCH_HISTORY_SHOWN * 4);
  if (error) return { texts: [], error };
  return { texts: recentSearchTexts(data), error: null };
}

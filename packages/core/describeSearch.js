/**
 * One typed request, start to finish, for both apps: read the sentence, count
 * it on the account, and say what the screen should do next. The web Search
 * page and the iPhone Home describe bar both come through here
 * (useDescribeSearch.js), so a search is recorded once and counted once.
 *
 * Reading is the free rules in pickerFromText.js. Only the iPhone passes
 * `askModel` (the phone's own language model, for a mood the rules missed);
 * web has no model and must not gain a paid one.
 *
 * Analytics, never the sentence:
 *   - understood and admitted: `tonight_request_described` through the
 *     onTonightPicker seam, after the record call has answered.
 *   - not understood: `action_failed`, action tonight_describe, no_data.
 *   - the record call failed: `action_failed`, action search_request_record.
 *     The search still runs: a database hiccup should not take the box away,
 *     and reading a sentence with the rules costs nothing.
 */
import { getConfig } from './config.js';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';
import { cleanPickerText, pickerRequestFromText } from './pickerFromText.js';
import { recordSearchRequest, searchesLeft } from './searchRequests.js';

/** The database's "200 in 24 hours, for anyone" refusal (20261221180000). */
const RATE_LIMITED = '53400';

/**
 * @typedef {object} DescribeSearchOutcome
 * @property {'empty'|'missed'|'limit'|'busy'|'ok'} status
 *   empty: nothing typed. missed: could not be read. limit: today's free
 *   allowance is used. busy: the flat daily ceiling. ok: draw `request`.
 * @property {string} text The request as recorded (trimmed, capped).
 * @property {import('./pickerFromText.js').PickerTextRequest|null} request
 * @property {import('./searchRequests.js').SearchAdmission|null} admission The database's answer, when it gave one.
 */

/**
 * @param {unknown} typed
 * @param {{
 *   platform: import('./searchRequests.js').SearchPlatform,
 *   threadId?: string|null,
 *   rerun?: boolean,
 *   keepMissed?: boolean,
 *   readContext?: Parameters<typeof pickerRequestFromText>[1],
 *   read?: typeof pickerRequestFromText,
 *   record?: typeof recordSearchRequest,
 * }} ctx `rerun`: picked from the list of past searches. `keepMissed` false leaves a sentence that
 *   could not be read unrecorded (web passes it for text that is a plain title search). `read` and
 *   `record` are for tests.
 * @returns {Promise<DescribeSearchOutcome>}
 */
export async function describeSearch(typed, { platform, threadId = null, rerun = false, keepMissed = true, readContext, read = pickerRequestFromText, record = recordSearchRequest }) {
  const text = cleanPickerText(typed);
  if (!text) return { status: 'empty', text: '', request: null, admission: null };

  const request = await read(text, readContext);
  if (!request) {
    reportActionFailure(FAILED_ACTIONS.TONIGHT_DESCRIBE, null, { kind: 'no_data', platform });
    // Kept to be read as feedback. It never uses the allowance, and a failed
    // save changes nothing the person sees.
    if (keepMissed) {
      const { error } = await record({ platform, text, understood: false, threadId });
      if (error) reportActionFailure(FAILED_ACTIONS.SEARCH_REQUEST_RECORD, error, { platform });
    }
    return { status: 'missed', text, request: null, admission: null };
  }

  const { admission, error } = await record({
    platform, text, understood: true, options: request.options, usedModel: request.usedModel, threadId,
  });
  if (error) {
    reportActionFailure(FAILED_ACTIONS.SEARCH_REQUEST_RECORD, error, { platform });
    if (error.code === RATE_LIMITED) return { status: 'busy', text, request: null, admission: null };
  } else if (!admission?.allowed) {
    return { status: 'limit', text, request: null, admission };
  }

  try {
    getConfig().onTonightPicker?.({
      action: 'described',
      fields: request.matched,
      field_count: request.matched.length,
      used_model: request.usedModel,
      media_type: request.options.mediaType,
      platform,
      rerun,
      searches_left: admission ? searchesLeft(admission) : null,
    });
  } catch { /* analytics is best-effort */ }
  return { status: 'ok', text, request, admission };
}

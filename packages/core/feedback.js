// The one place in-app feedback is saved from. Web and iPhone both call
// submitFeedback, so both send the same fields, including the device fields
// from clientContext.js that nobody is asked for.
//
// The insert is all this does. The owner's email and the Linear issue hang off
// a database trigger (notify-feedback), so a client cannot skip them and no
// credential lives in the app.
import { supabase } from './supabase.js';
import { clientContextFields, screenField } from './clientContext.js';

export const FEEDBACK_MAX = 4000;

/**
 * The row a client may insert into `feedback`. These keys are exactly the
 * columns `authenticated` is granted INSERT on; the unit test
 * `feedbackGrants.test.js` compares the two. Nothing else is sent: not the id,
 * not the sync columns the server writes.
 *
 * @param {object} input
 * @param {string | null | undefined} input.userId
 * @param {string | null | undefined} input.userEmail
 * @param {string} input.type 'bug' | 'feature' | 'general'
 * @param {string} input.message
 * @param {string[] | null} [input.attachments] Signed URLs or storage paths of uploaded screenshots.
 * @param {string | null} [input.screen] The route the person was on.
 */
export function feedbackRow({ userId, userEmail, type, message, attachments = null, screen = null }) {
  return {
    user_id: userId ?? null,
    user_email: userEmail ?? null,
    type,
    message: String(message ?? '').trim().slice(0, FEEDBACK_MAX),
    attachments: Array.isArray(attachments) && attachments.length ? attachments : null,
    ...clientContextFields(),
    screen: screenField(screen),
  };
}

/**
 * Save one piece of feedback.
 * @param {Parameters<typeof feedbackRow>[0]} input
 * @returns {Promise<{ error: { message?: string, code?: string } | null }>}
 */
export async function submitFeedback(input) {
  const { error } = await supabase.from('feedback').insert(feedbackRow(input));
  return { error: error ?? null };
}

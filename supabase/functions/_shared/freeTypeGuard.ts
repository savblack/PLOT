/**
 * "One type is free": the question a service-role function asks before it
 * writes movie and TV data for an account.
 *
 * The database already refuses those writes for a non-Premium account that
 * keeps Books, Games or Anime (the screen_read_only triggers, 20261207100000). This
 * exists so an import or a connected-account pull can stop before it starts,
 * with a sentence a person can read, instead of failing part-way with
 * `screen_read_only` after its retries.
 */
import { reportError } from './posthogLog.ts';

/** Shown to the person. Names the things, never "type". */
export const SCREEN_READ_ONLY_MESSAGE =
  'Movies and TV are read-only on your free plan. Go Premium to track them again.';
/** The machine-readable reason sent next to it. */
export const SCREEN_READ_ONLY_CODE = 'screen_read_only';

/**
 * True when this account may not add or change movies and TV. If the rule
 * cannot be read, the answer is false: the database trigger is the authority
 * and will still refuse, so a hiccup here must not stop everyone's imports.
 */
// deno-lint-ignore no-explicit-any
export async function screenReadOnly(admin: any, userId: string, caller: string): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc('can_user_track_type', { p_user: userId, p_type: 'screen' });
    if (error) {
      reportError(caller, `[${caller}] free-type check failed`, error.message);
      return false;
    }
    return data === false;
  } catch (reason) {
    reportError(caller, `[${caller}] free-type check failed`, String(reason));
    return false;
  }
}

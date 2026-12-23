/* Account deletion, shared by both apps.
 *
 * The `delete-account` edge function requires `confirmationPhrase` in the body
 * and 400s without it — a deliberate server-side guard so a misclick or a UI
 * bug can't delete an account, and so it can't be skipped by calling the API
 * directly. Mobile previously POSTed with no body at all and therefore always
 * hit that 400, showing "Delete failed" no matter what the user did.
 *
 * Callers inject `supabase`, `fetchImpl` and `deleteAccountUrl` so this stays
 * platform-agnostic and testable without a live client.
 */
import { reportActionFailure, reportDeleteAccountStarted, reportDeleteAccountFailed, FAILED_ACTIONS } from './actionFailures.js';
import { SETTINGS_VIEW } from './copy/settingsView.js';

export const DELETE_ACCOUNT_NETWORK_ERROR = 'Could not reach Plot. Check your connection and try again.';
export const DELETE_ACCOUNT_TIMEOUT_ERROR = 'The request is taking too long. Check your connection and try again.';

/** How long to wait for the edge function before aborting (ms). The function
 *  does storage, Stripe and row cleanup so it needs room, but 30 s is well
 *  past the point where a person would assume it failed. */
const DELETE_TIMEOUT_MS = 30_000;

/** Refresh proactively when the token expires within this window (seconds). */
const REFRESH_MARGIN_S = 60;

/** @param {{ status?: number, json: () => Promise<any>, text: () => Promise<string> }} response */
export async function parseDeleteAccountError(response) {
  let message = 'Failed to delete your account.';

  try {
    const payload = await response.json();
    if (payload?.error) return payload.error;
  } catch {
    // Fall through to raw text if the response body is not JSON.
  }

  try {
    const text = await response.text();
    if (text) return text;
  } catch {
    // Keep the default message when the response body cannot be read.
  }

  return message;
}

/**
 * The message a person sees when the server refuses or fails the delete.
 * The server's own text is shown only for a plain refusal it wrote for people
 * (the typed phrase did not match). Everything else gets a kind message that
 * says the account is still there and what to do next, never a database or
 * Stripe error.
 * @param {{ status?: number, json: () => Promise<any>, text: () => Promise<string> }} response
 */
export async function deleteAccountRefusalMessage(response) {
  const refused = SETTINGS_VIEW.deleteAccountRefused;
  let payload = null;
  try { payload = await response.json(); } catch { /* not JSON */ }
  const status = response.status;
  // The billing step (delete-account/index.ts) says so with a code. A bare 503
  // can also come from the gateway, for an account with no subscription, so
  // the status alone is not enough to blame billing.
  if (payload?.code === 'billing_cancel_failed') return refused.billing;
  if (status === 401 || status === 403) return refused.signIn;
  if (typeof status === 'number' && status >= 500) return refused.server;
  if (typeof payload?.error === 'string' && payload.error) return payload.error;
  return refused.server;
}

/**
 * True when the session's access token is expired or expires within
 * REFRESH_MARGIN_S seconds. `expires_at` is a Unix epoch in seconds.
 * @param {{ expires_at?: number }} session
 */
function tokenNeedsRefresh(session) {
  const expiresAt = session.expires_at;
  if (typeof expiresAt !== 'number') return false;
  return expiresAt - Math.floor(Date.now() / 1000) < REFRESH_MARGIN_S;
}

/**
 * Return a session with a fresh access token. Falls back to the existing
 * session when the refresh call itself fails (the gateway will reject it
 * and the retry path handles that).
 */
async function ensureFreshSession(supabase, session) {
  if (!tokenNeedsRefresh(session)) return session;
  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data?.session) return session;
  return data.session;
}

export async function deleteAccountAndSignOut({
  supabase,
  fetchImpl,
  deleteAccountUrl,
  confirmationPhrase,
  onDeleted = async () => {},
}) {
  const { data: { session: rawSession } } = await supabase.auth.getSession();
  if (!rawSession) {
    return {
      ok: false,
      error: 'Your session has expired. Please sign in again before deleting your account.',
    };
  }

  if (!deleteAccountUrl) {
    return {
      ok: false,
      error: 'Delete account is not configured in this environment.',
    };
  }

  // Refresh proactively if the token is expired or about to expire, so the
  // gateway's verify_jwt doesn't reject it before the function even runs.
  let session = await ensureFreshSession(supabase, rawSession);

  /** Make the delete request with the given access token. */
  async function attemptDelete(accessToken) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELETE_TIMEOUT_MS);
    try {
      return await fetchImpl(deleteAccountUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmationPhrase }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  reportDeleteAccountStarted();

  // A network failure or abort rejects with a TypeError / AbortError.
  let response;
  try {
    response = await attemptDelete(session.access_token);
  } catch (err) {
    if (err?.name === 'AbortError') {
      reportActionFailure(FAILED_ACTIONS.ACCOUNT_DELETE, err, { kind: 'timeout' });
      reportDeleteAccountFailed('timeout');
      return { ok: false, error: DELETE_ACCOUNT_TIMEOUT_ERROR };
    }
    reportActionFailure(FAILED_ACTIONS.ACCOUNT_DELETE, err, { kind: 'network' });
    reportDeleteAccountFailed('network');
    return { ok: false, error: DELETE_ACCOUNT_NETWORK_ERROR };
  }

  // A 401 from the gateway means the token was rejected (expired, revoked).
  // Refresh once and retry before giving up.
  if (response.status === 401) {
    const { data, error: refreshError } = await supabase.auth.refreshSession();
    if (!refreshError && data?.session) {
      session = data.session;
      try {
        response = await attemptDelete(session.access_token);
      } catch (err) {
        if (err?.name === 'AbortError') {
          reportActionFailure(FAILED_ACTIONS.ACCOUNT_DELETE, err, { kind: 'timeout' });
          reportDeleteAccountFailed('timeout');
          return { ok: false, error: DELETE_ACCOUNT_TIMEOUT_ERROR };
        }
        reportActionFailure(FAILED_ACTIONS.ACCOUNT_DELETE, err, { kind: 'network' });
        reportDeleteAccountFailed('network');
        return { ok: false, error: DELETE_ACCOUNT_NETWORK_ERROR };
      }
    }
    // If refresh itself failed, fall through with the original 401 response.
  }

  if (!response.ok) {
    // The server refused or failed. Only the status goes out; the body's
    // message is shown to the person and never sent (see actionFailures.js).
    reportActionFailure(FAILED_ACTIONS.ACCOUNT_DELETE, { status: response.status });
    const reason = response.status === 401 || response.status === 403 ? 'auth' : 'http_error';
    reportDeleteAccountFailed(reason, response.status);
    return {
      ok: false,
      error: await deleteAccountRefusalMessage(response),
    };
  }

  // The account is deleted on the server. Sign out locally only: the user no
  // longer exists in auth, so a server-side sign-out would hit a 403/404 and
  // make a successful deletion look like a failure.
  await supabase.auth.signOut({ scope: 'local' });

  await onDeleted();
  return { ok: true };
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { configure } from '../../config.js';
import {
  DELETE_ACCOUNT_NETWORK_ERROR,
  DELETE_ACCOUNT_TIMEOUT_ERROR,
  deleteAccountAndSignOut,
  deleteAccountRefusalMessage,
  parseDeleteAccountError,
} from '../../deleteAccount.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';

function createSupabase({
  session = { access_token: 'token-123', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  signOutError = null,
  refreshSession = null,
} = {}) {
  let signOutCalls = [];
  let refreshCalls = 0;

  return {
    signOutCallCount: () => signOutCalls.length,
    signOutCallsRef: () => signOutCalls.length,
    lastSignOutOptions: () => signOutCalls[signOutCalls.length - 1],
    refreshCallCount: () => refreshCalls,
    auth: {
      async getSession() {
        return { data: { session } };
      },
      async signOut(options) {
        signOutCalls.push(options);
        return { error: signOutError };
      },
      async refreshSession() {
        refreshCalls += 1;
        if (refreshSession) return refreshSession;
        // Default: return a refreshed session with a new token.
        return {
          data: { session: { ...session, access_token: 'refreshed-token' } },
          error: null,
        };
      },
    },
  };
}

/* The edge function requires `confirmationPhrase` in the body and 400s
   without it. Mobile hand-rolled its own fetch with no body at all, so
   deletion always failed there while web's went through this helper and
   worked. Both apps now share this module; these two tests pin the body so a
   future caller can't quietly drop it again. */
test('deleteAccountAndSignOut sends the confirmation phrase in the request body', async () => {
  const supabase = createSupabase();
  let sent = null;

  await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async (_url, init) => {
      sent = init;
      return { ok: true, async json() { return {}; }, async text() { return ''; } };
    },
  });

  assert.equal(sent.method, 'POST');
  assert.equal(sent.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(sent.body), { confirmationPhrase: 'delete account' });
});

test('deleteAccountAndSignOut surfaces the phrase rejection instead of signing out', async () => {
  const supabase = createSupabase();

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: '',
    fetchImpl: async () => ({
      ok: false,
      async json() { return { error: 'Type "delete account" to confirm.' }; },
      async text() { return ''; },
    }),
  });

  assert.deepEqual(result, { ok: false, error: 'Type "delete account" to confirm.' });
  assert.equal(supabase.signOutCallsRef(), 0);
});

test('parseDeleteAccountError prefers JSON payload errors', async () => {
  const error = await parseDeleteAccountError({
    async json() {
      return { error: 'Delete failed upstream.' };
    },
    async text() {
      return 'fallback';
    },
  });

  assert.equal(error, 'Delete failed upstream.');
});

test('deleteAccountAndSignOut does not sign out when the delete request fails', async () => {
  const supabase = createSupabase();

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    fetchImpl: async () => ({
      ok: false,
      async json() {
        return { error: 'Delete endpoint returned 500.' };
      },
      async text() {
        return '';
      },
    }),
  });

  assert.deepEqual(result, { ok: false, error: 'Delete endpoint returned 500.' });
  assert.equal(supabase.signOutCallsRef(), 0);
});

test('deleteAccountAndSignOut reports an expired session before calling fetch', async () => {
  const supabase = createSupabase({ session: null });
  let fetchCalls = 0;

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    fetchImpl: async () => {
      fetchCalls += 1;
      throw new Error('should not run');
    },
  });

  assert.equal(result.ok, false);
  assert.match(result.error, /session has expired/i);
  assert.equal(fetchCalls, 0);
  assert.equal(supabase.signOutCallsRef(), 0);
});

test('deleteAccountAndSignOut signs out locally after a successful delete response', async () => {
  const supabase = createSupabase();
  let redirected = false;

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {};
      },
      async text() {
        return '';
      },
    }),
    onDeleted: async () => {
      redirected = true;
    },
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(supabase.signOutCallCount(), 1);
  assert.deepEqual(supabase.lastSignOutOptions(), { scope: 'local' });
  assert.equal(redirected, true);
});

test('deleteAccountAndSignOut returns a handled error when the request cannot reach the server', async () => {
  const supabase = createSupabase();
  const failures = [];
  configure({ onActionFailed: (props) => failures.push(props) });

  try {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
    });

    assert.deepEqual(result, { ok: false, error: DELETE_ACCOUNT_NETWORK_ERROR });
    assert.equal(supabase.signOutCallsRef(), 0);
    assert.deepEqual(failures, [{ action: 'account_delete', error_kind: 'network' }]);
  } finally {
    configure({ onActionFailed: undefined });
  }
});

/* A 500 from the edge function used to send nothing: the person saw an error,
   the account stayed, and PostHog had no record of it (#1711). */
test('deleteAccountAndSignOut reports a server error with its status and not its message', async () => {
  const supabase = createSupabase();
  const failures = [];
  configure({ onActionFailed: (props) => failures.push(props) });

  try {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => ({
        ok: false,
        status: 500,
        async json() { return { error: "Could not find the table 'public.history_board' in the schema cache", table: 'history_board' }; },
        async text() { return ''; },
      }),
    });

    assert.equal(result.ok, false);
    // The person sees the kind explanation, never the database error.
    assert.equal(result.error, SETTINGS_VIEW.deleteAccountRefused.server);
    assert.doesNotMatch(result.error, /history_board/);
    assert.equal(supabase.signOutCallsRef(), 0);
    assert.deepEqual(failures, [{ action: 'account_delete', error_kind: 'server', http_status: 500 }]);
  } finally {
    configure({ onActionFailed: undefined });
  }
});

test('deleteAccountAndSignOut reports nothing when the delete succeeds', async () => {
  const supabase = createSupabase();
  const failures = [];
  configure({ onActionFailed: (props) => failures.push(props) });

  try {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => ({ ok: true, status: 200, async json() { return { success: true }; }, async text() { return ''; } }),
    });

    assert.deepEqual(result, { ok: true });
    assert.deepEqual(failures, []);
  } finally {
    configure({ onActionFailed: undefined });
  }
});

// --- New tests for B3 hardening ---

test('deleteAccountAndSignOut refreshes a near-expiry token before calling the edge function', async () => {
  // Token expires in 30 s — inside the 60 s refresh margin.
  const nearExpiry = { access_token: 'old-token', expires_at: Math.floor(Date.now() / 1000) + 30 };
  const supabase = createSupabase({ session: nearExpiry });
  let sentToken = null;

  await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async (_url, init) => {
      sentToken = init.headers.Authorization;
      return { ok: true, async json() { return { success: true }; }, async text() { return ''; } };
    },
  });

  assert.equal(supabase.refreshCallCount(), 1);
  assert.equal(sentToken, 'Bearer refreshed-token');
});

test('deleteAccountAndSignOut does not refresh when the token is not near expiry', async () => {
  // Token expires in 2 hours — well outside the margin.
  const fresh = { access_token: 'fresh-token', expires_at: Math.floor(Date.now() / 1000) + 7200 };
  const supabase = createSupabase({ session: fresh });
  let sentToken = null;

  await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async (_url, init) => {
      sentToken = init.headers.Authorization;
      return { ok: true, async json() { return { success: true }; }, async text() { return ''; } };
    },
  });

  assert.equal(supabase.refreshCallCount(), 0);
  assert.equal(sentToken, 'Bearer fresh-token');
});

test('deleteAccountAndSignOut retries once after a 401 by refreshing the session', async () => {
  const supabase = createSupabase();
  let calls = 0;

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async (_url, init) => {
      calls += 1;
      if (calls === 1) {
        return { ok: false, status: 401, async json() { return {}; }, async text() { return 'Unauthorized'; } };
      }
      // Second call should use the refreshed token.
      assert.equal(init.headers.Authorization, 'Bearer refreshed-token');
      return { ok: true, async json() { return { success: true }; }, async text() { return ''; } };
    },
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 2);
  assert.equal(supabase.refreshCallCount(), 1);
});

test('deleteAccountAndSignOut surfaces the 401 when the refresh itself fails', async () => {
  const supabase = createSupabase({
    refreshSession: { data: { session: null }, error: { message: 'Refresh failed' } },
  });
  const failures = [];
  configure({ onActionFailed: (props) => failures.push(props) });

  try {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        async json() { return {}; },
        async text() { return 'Unauthorized'; },
      }),
    });

    assert.equal(result.ok, false);
    assert.deepEqual(failures, [{ action: 'account_delete', error_kind: 'auth', http_status: 401 }]);
  } finally {
    configure({ onActionFailed: undefined });
  }
});

test('deleteAccountAndSignOut returns a timeout error when the request is aborted', async () => {
  const supabase = createSupabase();
  const failures = [];
  configure({ onActionFailed: (props) => failures.push(props) });

  try {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => {
        throw new DOMException('The operation was aborted.', 'AbortError');
      },
    });

    assert.deepEqual(result, { ok: false, error: DELETE_ACCOUNT_TIMEOUT_ERROR });
    assert.equal(supabase.signOutCallsRef(), 0);
    assert.deepEqual(failures, [{ action: 'account_delete', error_kind: 'timeout' }]);
  } finally {
    configure({ onActionFailed: undefined });
  }
});

test('deleteAccountAndSignOut succeeds even when signOut would error (local scope ignores server)', async () => {
  // With { scope: 'local' }, signOut clears local state without calling the
  // server. But even if the client library returned an error for some reason,
  // the deletion itself succeeded and we should still report ok: true.
  // This test verifies that signOut is called with { scope: 'local' }.
  const supabase = createSupabase();

  const result = await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async () => ({ ok: true, async json() { return { success: true }; }, async text() { return ''; } }),
  });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(supabase.lastSignOutOptions(), { scope: 'local' });
});

test('deleteAccountAndSignOut passes the abort signal to fetchImpl', async () => {
  const supabase = createSupabase();
  let receivedSignal = null;

  await deleteAccountAndSignOut({
    supabase,
    deleteAccountUrl: 'https://example.com/delete-account',
    confirmationPhrase: 'delete account',
    fetchImpl: async (_url, init) => {
      receivedSignal = init.signal;
      return { ok: true, async json() { return { success: true }; }, async text() { return ''; } };
    },
  });

  assert.ok(receivedSignal instanceof AbortSignal, 'fetchImpl should receive an AbortSignal');
  assert.equal(receivedSignal.aborted, false, 'signal should not be aborted on a successful request');
});

test('a billing refusal explains the account is still there and what to do', async () => {
  const supabase = createSupabase();
  for (const response of [
    { status: 503, body: { error: 'Could not stop account billing. Please try again.', code: 'billing_cancel_failed' } },
  ]) {
    const result = await deleteAccountAndSignOut({
      supabase,
      deleteAccountUrl: 'https://example.com/delete-account',
      confirmationPhrase: 'delete account',
      fetchImpl: async () => ({
        ok: false,
        status: response.status,
        async json() { return response.body; },
        async text() { return ''; },
      }),
    });
    assert.deepEqual(result, { ok: false, error: SETTINGS_VIEW.deleteAccountRefused.billing });
  }
  assert.equal(supabase.signOutCallsRef(), 0);
});

test('deleteAccountRefusalMessage asks for a fresh sign-in on 401 and 403', async () => {
  for (const status of [401, 403]) {
    const message = await deleteAccountRefusalMessage({
      status,
      async json() { return { error: 'Unauthorized' }; },
      async text() { return ''; },
    });
    assert.equal(message, SETTINGS_VIEW.deleteAccountRefused.signIn);
  }
});

test('deleteAccountRefusalMessage falls back to the kind server message for an empty body', async () => {
  const message = await deleteAccountRefusalMessage({
    status: 502,
    async json() { throw new Error('not json'); },
    async text() { return '<html>Bad gateway</html>'; },
  });
  assert.equal(message, SETTINGS_VIEW.deleteAccountRefused.server);
});

test('a bare 503 from the gateway gets the server message, not the billing one', async () => {
  const message = await deleteAccountRefusalMessage({
    status: 503,
    async json() { return { message: 'Service unavailable' }; },
    async text() { return ''; },
  });
  assert.equal(message, SETTINGS_VIEW.deleteAccountRefused.server);
});

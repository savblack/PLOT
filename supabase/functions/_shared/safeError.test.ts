import { assertEquals } from 'jsr:@std/assert@1';
import { clientSafeError, isFetchFailure, redactSecrets, safeErrorDetail } from './safeError.ts';

const TMDB_FAILURE = 'error sending request for url (https://api.themoviedb.org/3/movie/1?language=en-US&api_key=abc123SECRET): connection reset';

Deno.test('redactSecrets cuts key and token values out of a URL', () => {
  const out = redactSecrets(TMDB_FAILURE);
  assertEquals(out.includes('abc123SECRET'), false);
  assertEquals(out.includes('api_key=[redacted]'), true);
  assertEquals(out.includes('language=en-US'), true);
  assertEquals(
    redactSecrets('https://10-0-0-1.x.plex.direct:32400/status/sessions/history/all?X-Plex-Token=tok_SECRET&sort=viewedAt'),
    'https://10-0-0-1.x.plex.direct:32400/status/sessions/history/all?X-Plex-Token=[redacted]&sort=viewedAt',
  );
  assertEquals(redactSecrets('Authorization: Bearer abc.def-123'), 'Authorization: Bearer [redacted]');
});

Deno.test('redactSecrets leaves ordinary text alone', () => {
  assertEquals(redactSecrets('Plex history request failed (503)'), 'Plex history request failed (503)');
  assertEquals(redactSecrets('Simkl API error 500 at /sync/activities'), 'Simkl API error 500 at /sync/activities');
});

Deno.test('safeErrorDetail keeps the error name and never the secret', () => {
  const detail = safeErrorDetail(new TypeError(TMDB_FAILURE));
  assertEquals(detail.startsWith('TypeError: '), true);
  assertEquals(detail.includes('abc123SECRET'), false);
  assertEquals(safeErrorDetail(null), 'Error: unknown error');
  assertEquals(safeErrorDetail(new Error('x'.repeat(1000))).length <= 310, true);
});

Deno.test('what fetch throws is recognized', () => {
  assertEquals(isFetchFailure(new TypeError('error sending request')), true);
  assertEquals(isFetchFailure(new DOMException('Signal timed out.', 'TimeoutError')), true);
  assertEquals(isFetchFailure(new Error('Plex history request failed (503)')), false);
});

Deno.test('clientSafeError passes our own messages and replaces everything else', () => {
  const fallback = 'Sync failed. Try again.';
  assertEquals(clientSafeError(new Error('Simkl authorization was revoked. Reconnect your account.'), fallback),
    'Simkl authorization was revoked. Reconnect your account.');
  // A network failure, with or without a secret in it.
  assertEquals(clientSafeError(new TypeError(TMDB_FAILURE), fallback), fallback);
  assertEquals(clientSafeError(new TypeError('error sending request'), fallback), fallback);
  assertEquals(clientSafeError(new DOMException('The signal has been aborted', 'AbortError'), fallback), fallback);
  // A plain Error that still quotes a URL or a secret.
  assertEquals(clientSafeError(new Error('failed for https://example.com/x'), fallback), fallback);
  assertEquals(clientSafeError(new Error('bad request ?api_key=abc'), fallback), fallback);
  // A database error object is not an Error.
  assertEquals(clientSafeError({ message: 'duplicate key value violates unique constraint', code: '23505' }, fallback), fallback);
  assertEquals(clientSafeError(new Error(''), fallback), fallback);
  assertEquals(clientSafeError(undefined, fallback), fallback);
});

// Error text that is safe to log, store or send to a caller.
//
// A failed Deno `fetch` throws a TypeError whose message quotes the full
// request URL ("error sending request for url (https://…?api_key=…)"). Three
// functions put a secret in that URL (TMDB's api_key, a Plex token) and then
// returned or stored `err.message`, so a network blip could hand the secret to
// a browser or leave it in a row the client reads. 2026-12-14 audit finding.
//
// Two tools, for the two places an error goes:
//   safeErrorDetail(err)        for our own logs: the message with secrets cut out.
//   clientSafeError(err, text)  for a response or a stored `last_error`: only a
//                               message this codebase wrote itself, else `text`.

const SECRET_PARAM = /([?&;\s(]|^)(api_key|x-plex-token|access_token|refresh_token|client_secret|client_id|token|code|key)=[^&\s)"'<>]*/gi;
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi;

/** Cut secret-bearing query values and authorization values out of a string. */
export function redactSecrets(text: string): string {
  return text.replace(SECRET_PARAM, '$1$2=[redacted]').replace(BEARER, '$1 [redacted]');
}

function messageOf(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return '';
}

/** For server logs only: error name plus a redacted, bounded message. */
export function safeErrorDetail(err: unknown): string {
  const name = err instanceof Error ? err.name : 'Error';
  return `${name}: ${redactSecrets(messageOf(err)).slice(0, 300) || 'unknown error'}`;
}

/** True for what `fetch` itself throws: a network failure, a refused redirect, a timeout or an abort. */
export function isFetchFailure(err: unknown): boolean {
  return err instanceof TypeError || err instanceof DOMException;
}

/**
 * The message to show or store, or `fallback` when the error is not one this
 * codebase wrote. Anything `fetch` threw, anything that is not an Error (a
 * database error object), and anything that mentions a URL or carried a secret
 * becomes the fallback.
 */
export function clientSafeError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || isFetchFailure(err)) return fallback;
  const message = err.message;
  if (!message || message.includes('://') || redactSecrets(message) !== message) return fallback;
  return message.slice(0, 300);
}

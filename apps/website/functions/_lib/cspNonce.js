// A per-response nonce for the Content-Security-Policy the middleware sets on
// server-rendered pages. Why it exists: see withSecurityHeaders in
// ../_middleware.js.

/** Adds 'nonce-<nonce>' as the first script-src source. */
export function withNonce(policy, nonce) {
  return policy.replace(/(^|;\s*)script-src /, `$1script-src 'nonce-${nonce}' `);
}

/** 128 random bits, base64. */
export function freshNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

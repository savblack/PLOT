import { useEffect, useRef, useState } from 'react';
import { EVENTS, track } from '../lib/analytics.js';
import { AUTH_PAGE } from '../copy/authPage.js';
import { CAPTCHA_SCRIPT_LOAD_TIMEOUT_MS, CAPTCHA_SCRIPT_LOAD_RETRIES } from '@plot/core/captchaGate.js';

// Cloudflare Turnstile — invisible/managed CAPTCHA for Supabase Auth.
// Renders nothing when no site key is configured (local dev / CI), so the
// component is a no-op until Turnstile is enabled in the Supabase dashboard.

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise = null;
let scriptLoadAttempt = 0;

/**
 * Load the Turnstile script with a per-attempt timeout and automatic retries.
 * On failure, retries up to CAPTCHA_SCRIPT_LOAD_RETRIES times with a
 * cache-busting query parameter so a CDN edge cache cannot serve the same
 * broken response. Resets the shared promise between retries so a later
 * render effect or manual Retry can try again.
 */
function loadScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = (async () => {
    const maxAttempts = 1 + CAPTCHA_SCRIPT_LOAD_RETRIES;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (window.turnstile) return;
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          // Cache-bust on retries so a CDN edge cannot serve the same
          // broken response (e.g. a blocked 403 that was cached).
          scriptLoadAttempt += 1;
          s.src = attempt === 1
            ? SCRIPT_SRC
            : `${SCRIPT_SRC}&_cb=${scriptLoadAttempt}`;
          s.async = true;
          s.defer = true;
          // Without this, anything thrown inside Cloudflare's script reaches
          // window.onerror as the opaque "Script error." with no message and
          // no stack — the browser's same-origin policy for script errors.
          // challenges.cloudflare.com serves the script with
          // `access-control-allow-origin: *` on both the 302 and the redirect
          // target, so opting into CORS here costs nothing and makes any
          // future Turnstile breakage legible on the signup path.
          s.crossOrigin = 'anonymous';
          let settled = false;
          const timer = setTimeout(() => {
            if (!settled) { settled = true; reject(new Error('Turnstile script load timed out')); }
          }, CAPTCHA_SCRIPT_LOAD_TIMEOUT_MS);
          s.onload = () => {
            if (!settled) { settled = true; clearTimeout(timer); resolve(); }
          };
          s.onerror = () => {
            if (!settled) { settled = true; clearTimeout(timer); reject(new Error('Turnstile failed to load')); }
          };
          document.head.appendChild(s);
        });
        // Success — script loaded.
        return;
      } catch {
        // Backoff before the next retry: 1 s after first failure, 2 s after second.
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, attempt * 1000));
        }
      }
    }
    // All attempts exhausted.
    scriptPromise = null;
    throw new Error('Turnstile failed to load after retries');
  })();

  return scriptPromise;
}

// One failure is enough to arm signup-bypass. Waiting for a second failure
// never happened in practice (signup_captcha_blocked fired, signup_bypass_offered
// did not), so the email path stayed disabled. A later success still clears it.
const PERSISTENT_FAILURE_THRESHOLD = 1;

/**
 * @param {object}   props
 * @param {string}   [props.siteKey]    Turnstile site key; when falsy the widget is not rendered.
 * @param {Function} props.onToken      Called with the token string on success, or null on expiry/error/reset.
 * @param {number}   [props.resetSignal] Bump this number to drop the used token and fetch a fresh one.
 * @param {number}   [props.executeSignal] Bump this number to run a fresh challenge now. The widget
 *                                      also runs on load, so this is only for retries.
 * @param {Function} [props.onInteractive] Called when Cloudflare escalates to its "Verify you are
 *                                      human" checkbox. No token arrives until the person taps it.
 * @param {Function} [props.onBlocked]  Called with the 1-based attempt number and a kind string
 *                                      ('script_load' | 'widget_error' | 'widget_timeout' |
 *                                      'unsupported') each time the widget fails to load or errors.
 * @param {Function} [props.onPersistentlyBlocked] Called with true once failures cross
 *                                      PERSISTENT_FAILURE_THRESHOLD (signals a caller may want
 *                                      to offer an alternate path), and again with false if the
 *                                      widget later succeeds (e.g. after Retry actually works).
 * @param {Function} [props.onScriptLoadFailed] Called when the Turnstile script could not be
 *                                      loaded after all retries. Callers should skip the widget
 *                                      wait on submit — there is nothing to wait for.
 * @param {string}   [props.failureMessage] First-failure line. Neutral unless the caller
 *                                      passes signup copy. Login, reset, and magic link have no bypass.
 * @param {string}   [props.blockedMessage] Persistent-failure line. Same rule as failureMessage.
 * @param {Function} [props.onStart]    Called once, when the first real interaction starts the
 *                                      check, so the caller can start its own wait from then.
 */
export default function Turnstile({
  siteKey,
  onToken,
  resetSignal = 0,
  executeSignal = 0,
  onInteractive,
  onBlocked,
  onPersistentlyBlocked,
  onScriptLoadFailed,
  failureMessage = AUTH_PAGE.verificationFailed,
  blockedMessage = AUTH_PAGE.verificationBlocked,
  onStart,
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const onBlockedRef = useRef(onBlocked);
  const onInteractiveRef = useRef(onInteractive);
  const onPersistentlyBlockedRef = useRef(onPersistentlyBlocked);
  const onScriptLoadFailedRef = useRef(onScriptLoadFailed);
  const [failCount, setFailCount] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const executeSignalRef = useRef(0);
  const lastExecutedRef = useRef(0);
  const runExecuteRef = useRef(() => {});
  const onStartRef = useRef(onStart);
  useEffect(() => { onStartRef.current = onStart; }, [onStart]);
  // Reliability gate: track captcha load time and failures. Fires once per mount.
  const captchaLoadStartRef = useRef(0);
  const captchaLoadedRef = useRef(false);
  // The check waits for the person to do something on the page. Run on load,
  // Cloudflare's "Verify you are human" box could appear before anyone had
  // touched the form. Any trusted tap, click, key or focus counts, not just the
  // form fields: the submit button stays off until a token arrives, and a
  // password manager can fill the fields without focusing them, so waiting for
  // a field alone could leave the button off for good. Typing an email and
  // password is usually long enough for the check to finish unseen.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!siteKey || started || typeof window === 'undefined') return undefined;
    const events = ['pointerdown', 'touchstart', 'keydown', 'focusin', 'input'];
    const onFirst = (event) => {
      if (!event.isTrusted) return;
      events.forEach(name => window.removeEventListener(name, onFirst, true));
      setStarted(true);
      onStartRef.current?.();
    };
    events.forEach(name => window.addEventListener(name, onFirst, { capture: true, passive: true }));
    return () => events.forEach(name => window.removeEventListener(name, onFirst, true));
  }, [siteKey, started]);

  // Keep the latest callbacks without re-running the render effect below.
  useEffect(() => { onTokenRef.current = onToken; }, [onToken]);
  useEffect(() => { onBlockedRef.current = onBlocked; }, [onBlocked]);
  useEffect(() => { onInteractiveRef.current = onInteractive; }, [onInteractive]);
  useEffect(() => { onPersistentlyBlockedRef.current = onPersistentlyBlocked; }, [onPersistentlyBlocked]);
  useEffect(() => { onScriptLoadFailedRef.current = onScriptLoadFailed; }, [onScriptLoadFailed]);

  useEffect(() => {
    runExecuteRef.current = () => {
      const signal = executeSignalRef.current;
      if (!signal || lastExecutedRef.current === signal) return;
      const id = widgetIdRef.current;
      if (!id || !window.turnstile?.reset) return;
      lastExecutedRef.current = signal;
      // The widget renders with execution "render", so reset() alone starts
      // a fresh challenge. Calling execute() on top would ask twice.
      onTokenRef.current?.(null);
      try { window.turnstile.reset(id); } catch { /* widget already gone */ }
    };
  }, []);

  // Render once per site key (and again on manual retry).
  useEffect(() => {
    if (!siteKey || !started) return undefined;
    let cancelled = false;
    const reportFailure = (kind) => {
      if (cancelled) return;
      setFailCount((n) => {
        const next = n + 1;
        onBlockedRef.current?.(next, kind);
        if (next === PERSISTENT_FAILURE_THRESHOLD) onPersistentlyBlockedRef.current?.(true);
        return next;
      });
    };
    // Allow a fresh script load attempt on manual retry.
    if (retryNonce > 0) scriptPromise = null;
    if (!captchaLoadStartRef.current) captchaLoadStartRef.current = performance.now();
    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          // Hidden unless a challenge genuinely needs interaction. The
          // challenge starts on the first interaction (above), so a token is
          // usually ready before anyone presses the button. (Until 2026-11 it
          // waited for execute() on submit, which made people verify, fail,
          // and go round again.) Tokens last five minutes. When one expires,
          // Cloudflare fetches the next one itself ("refresh-expired: auto"),
          // once per expiry, so there is no refresh loop to manage here.
          appearance: 'interaction-only',
          execution: 'render',
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          retry: 'never',
          callback: (token) => {
            onTokenRef.current?.(token);
            if (cancelled) return;
            if (!captchaLoadedRef.current) {
              captchaLoadedRef.current = true;
              track(EVENTS.SIGNUP_CAPTCHA_LOADED, { load_ms: Math.round(performance.now() - captchaLoadStartRef.current) });
            }
            setFailCount((n) => { if (n >= PERSISTENT_FAILURE_THRESHOLD) onPersistentlyBlockedRef.current?.(false); return 0; });
          },
          'expired-callback': () => {
            onTokenRef.current?.(null);
            track(EVENTS.SIGNUP_CAPTCHA_FAILED, { reason: 'expired' });
          },
          'error-callback': () => {
            onTokenRef.current?.(null);
            track(EVENTS.SIGNUP_CAPTCHA_FAILED, { reason: 'challenge_error' });
            reportFailure('widget_error');
          },
          'timeout-callback': () => {
            onTokenRef.current?.(null);
            track(EVENTS.SIGNUP_CAPTCHA_FAILED, { reason: 'timeout' });
            reportFailure('widget_timeout');
          },
          'unsupported-callback': () => {
            onTokenRef.current?.(null);
            track(EVENTS.SIGNUP_CAPTCHA_FAILED, { reason: 'unsupported' });
            reportFailure('unsupported');
          },
          // The invisible check escalated to the checkbox. The token now
          // waits on a tap, so the page must keep waiting for it.
          'before-interactive-callback': () => onInteractiveRef.current?.(),
        });
        runExecuteRef.current();
      })
      .catch(() => {
        onTokenRef.current?.(null);
        track(EVENTS.SIGNUP_CAPTCHA_FAILED, { reason: 'load_error' });
        reportFailure('script_load');
        onScriptLoadFailedRef.current?.();
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current); } catch { /* widget already gone */ }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, started, retryNonce]);

  // Reset to a fresh token when asked (tokens are single-use). With
  // execution "render", reset also starts the next challenge, so the next
  // attempt has a token waiting.
  useEffect(() => {
    if (!resetSignal || !widgetIdRef.current || !window.turnstile) return;
    try { window.turnstile.reset(widgetIdRef.current); } catch { /* widget already gone */ }
    onTokenRef.current?.(null);
  }, [resetSignal]);

  useEffect(() => {
    executeSignalRef.current = executeSignal;
    runExecuteRef.current();
  }, [executeSignal]);

  if (!siteKey) return null;
  // No reserved height — interaction-only keeps the widget hidden until (if
  // ever) a challenge is required, and challenges render as an overlay.
  return (
    <div>
      <div
        ref={containerRef}
        className="auth-turnstile"
        style={{ display: 'flex', justifyContent: 'center' }}
      />
      {failCount >= 1 ? (
        <p className="auth-turnstile-error" role="alert">
          {failCount > PERSISTENT_FAILURE_THRESHOLD ? blockedMessage : failureMessage}{' '}
          <button type="button" onClick={() => setRetryNonce((n) => n + 1)}>
            {AUTH_PAGE.verificationRetry}
          </button>
        </p>
      ) : null}
    </div>
  );
}

// Cold-start magic links on the iOS scene lifecycle. Expo Router reads
// ExpoLinking.getLinkingURL(), which stays empty when the URL arrives only in
// the scene connection options, so the auth callback screen never mounts.
// React Native's getInitialURL() does see that URL. The root layout and the
// callback screen both call this, and the first one wins.
//
// plot://auth/callback also never reaches app/(auth)/callback.tsx while the
// app is running: expo-router reads it as /auth/callback, which no route
// matches, so +not-found sends it home. Handling it here is what makes these
// links sign in at all.
import * as Linking from 'expo-linking';
import { createClient, type EmailOtpType } from '@supabase/supabase-js';
import { getConfig } from '@plot/core/config.js';
import { supabase } from './supabase';
import { reportBypassSignupConfirmed } from './bypassSignupReport';
import { readStorage, removeStorage, writeStorage } from './storage';

// Login CSRF guard. plot:// is a custom scheme, so any app or web page can
// open plot://auth/callback with a token for an account of its choosing. A
// link is honoured only when all of these hold:
//   1. nobody is signed in (a link never replaces a session),
//   2. this device started an email sign-in within the link lifetime, and
//   3. the account the link signs in is the address that was typed here.
// 3 is what stops someone who knows the person is on the "check your inbox"
// step: the only account that passes is the one this phone asked for.
//
// The marker lives in AsyncStorage (like the Trakt and Simkl OAuth state),
// not in memory, because the person leaves for their mail app and iOS may
// kill Plot before they come back. It holds no secret: an address and a time.
//
// A link asked for on another device cannot be a plot:// link. The redirect
// is chosen by the requester: web asks for https://app.theplot.tv/auth/callback,
// signup-bypass only uses the app scheme for client 'app' (this app), and
// password reset goes to the web callback even from here. So every legitimate
// plot:// link was requested by a copy of this app. The one case this refuses
// is asking on one phone and tapping the link on a second: that phone shows
// the sign-in screen, where the code from the same email still works.
const PENDING_KEY = 'plot_auth_link_pending';
// GoTrue caps an email link's life at 24 hours (the project default is 1).
const PENDING_EMAIL_MS = 24 * 60 * 60 * 1000;
// A Google redirect that arrives as a plain deep link (see
// app/(auth)/callback.tsx) has no typed address to match, so it gets a short
// window instead.
const PENDING_OAUTH_MS = 10 * 60 * 1000;
const ANY_ACCOUNT = '*';
const PENDING_MAX_ENTRIES = 5;

/** Address (lowercased) or ANY_ACCOUNT → time in ms after which it lapses. */
type PendingAuthLinks = Record<string, number>;

function normalizeEmail(email: string | null | undefined) {
  return (email ?? '').trim().toLowerCase();
}

async function readPendingAuthLinks(): Promise<PendingAuthLinks> {
  const raw = await readStorage(PENDING_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const live: PendingAuthLinks = {};
    for (const [key, expiresAt] of Object.entries(parsed as Record<string, unknown>)) {
      // The upper bound drops an entry written while the clock was wrong.
      if (typeof expiresAt === 'number' && expiresAt > now && expiresAt <= now + PENDING_EMAIL_MS) {
        live[key] = expiresAt;
      }
    }
    return live;
  } catch {
    return {};
  }
}

/**
 * Call right before asking for an emailed link (pass the address) or starting
 * Google (pass null). Several addresses can be pending at once, so asking for
 * a second link does not strand the first.
 */
export async function rememberPendingAuthLink(email: string | null) {
  const key = email === null ? ANY_ACCOUNT : normalizeEmail(email);
  if (!key) return;
  const pending = await readPendingAuthLinks();
  pending[key] = Date.now() + (email === null ? PENDING_OAUTH_MS : PENDING_EMAIL_MS);
  const newest = Object.entries(pending).sort((a, b) => b[1] - a[1]).slice(0, PENDING_MAX_ENTRIES);
  await writeStorage(PENDING_KEY, JSON.stringify(Object.fromEntries(newest)));
}

// How long a Google marker lives once the sign-in sheet has closed without a
// session: long enough for a redirect that arrives as a deep link a moment
// after the sheet reports "dismissed", and no longer.
const PENDING_OAUTH_GRACE_MS = 30 * 1000;

/**
 * Call when the Google sign-in sheet returns. A finished sign-in needs no
 * marker; a cancelled one keeps it for a few seconds only, so cancelling does
 * not leave a ten-minute window in which any link would be accepted.
 */
export async function settlePendingOAuth(signedIn: boolean) {
  const pending = await readPendingAuthLinks();
  if (!pending[ANY_ACCOUNT]) return;
  if (signedIn) delete pending[ANY_ACCOUNT];
  else pending[ANY_ACCOUNT] = Math.min(pending[ANY_ACCOUNT], Date.now() + PENDING_OAUTH_GRACE_MS);
  if (Object.keys(pending).length === 0) await removeStorage(PENDING_KEY);
  else await writeStorage(PENDING_KEY, JSON.stringify(pending));
}

// A client that keeps nothing: no stored session, no refresh timer, and none
// of the app's onAuthStateChange listeners. A link is checked here first, so a
// link this phone did not ask for never signs the real client in, even for a
// moment. (The real client's listeners identify the person to analytics and
// load their profile the instant a session appears.)
function probeClient() {
  const { supabaseUrl, supabaseAnonKey } = getConfig();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function pendingAllows(pending: PendingAuthLinks, email: string | null | undefined) {
  if (pending[ANY_ACCOUNT]) return true;
  const key = normalizeEmail(email);
  return Boolean(key && pending[key]);
}

type AuthLink =
  | { kind: 'otp', tokenHash: string, type: EmailOtpType }
  | { kind: 'session', access_token: string, refresh_token: string };

function parseAuthLink(url: string, otpTypes: ReadonlyArray<EmailOtpType>): AuthLink | null {
  // `token` is the older name a custom email template may still use.
  if (url.includes('token_hash=') || /[?&]token=/.test(url.split('#')[0])) {
    const parsed = Linking.parse(url);
    const tokenHash = (parsed.queryParams?.token_hash ?? parsed.queryParams?.token) as string | undefined;
    const type = parsed.queryParams?.type as EmailOtpType | undefined;
    if (!tokenHash || !type || !otpTypes.includes(type)) return null;
    return { kind: 'otp', tokenHash, type };
  }
  // signup-bypass links come from the Admin API's generateLink, so GoTrue
  // verifies them itself and redirects with the session in the fragment
  // (plot://auth/callback#access_token=…&refresh_token=…) instead of a
  // token_hash. detectSessionInUrl is off (lib/configureCore.ts).
  if (!url.includes('auth/callback')) return null;
  const hash = url.split('#')[1];
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) return null;
  return { kind: 'session', access_token, refresh_token };
}

const MAGIC_LINK_ONLY: ReadonlyArray<EmailOtpType> = ['magiclink'];

let consumedUrl: string | null = null;

/**
 * otpTypes: which token_hash link types the caller handles. The root layout
 * keeps to magic links; the callback screen passes the full app set.
 */
export async function consumeMagicLink(url: string | null, otpTypes: ReadonlyArray<EmailOtpType> = MAGIC_LINK_ONLY) {
  if (!url || consumedUrl === url) return;
  const link = parseAuthLink(url, otpTypes);
  if (!link) return;
  // Set before the first await: the root layout and the callback screen call
  // this with the same URL in the same tick, and only one may go on.
  consumedUrl = url;

  const { data: { session } } = await supabase.auth.getSession();
  if (session) return;
  const pending = await readPendingAuthLinks();
  if (Object.keys(pending).length === 0) return;

  // Whose link it is can only be known after GoTrue answers: a token_hash is
  // opaque, and the access token's claims cannot be trusted beforehand
  // (setSession refreshes an expired one from the refresh token without ever
  // checking it). So ask on the probe client, and hand the session to the real
  // client only when it is for an address this device asked about.
  const probe = probeClient();
  const { data, error } = link.kind === 'otp'
    ? await probe.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })
    : await probe.auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
  // A failed link (expired, already used) leaves the marker for a newer one.
  if (error || !data.user || !data.session) return;
  if (!pendingAllows(pending, data.user.email)) return;

  // The probe's tokens, not the link's: verifying or refreshing may have
  // rotated the refresh token, and only the newest one is still valid.
  const adopted = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (adopted.error) return;
  await removeStorage(PENDING_KEY);
  if (link.kind === 'session') await reportBypassSignupConfirmed(data.user);
}

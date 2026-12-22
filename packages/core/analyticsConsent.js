/**
 * Analytics consent: who has to say yes before Plot counts anything.
 *
 * Visitors whose device looks like it is in the EU, the EEA, the UK or
 * Switzerland get no analytics until they press Allow. Everyone else keeps
 * analytics on, with the opt-out. One answer is stored per browser (web) or
 * per device (iPhone), and it wins over the region in both directions.
 *
 * The region comes from the device's time zone setting, not from its IP
 * address. The static marketing pages run no server code, so there is no
 * request to read a country from, and a time zone needs no lookup and sends
 * nothing anywhere. It errs toward asking: anything that says nothing about a
 * place (UTC, a zone that cannot be read) is asked too.
 *
 * Platform-agnostic: nothing here touches document, window or storage. The
 * web app reads and writes the cookie itself (apps/web/src/lib/analyticsChoice.js),
 * mobile keeps the answer in AsyncStorage. The marketing site and the
 * server-rendered pages cannot import this module, so
 * apps/website/js/analytics-gate.js carries its own copy of the same rules,
 * held to this one by apps/web/tests/unit/analyticsGateParity.test.js.
 */

/** The one cookie. Scoped to .theplot.tv so the site and the app share it. */
export const ANALYTICS_CHOICE_COOKIE = 'plot_dnt';
/** `plot_dnt=1` has meant "do not track" since the ?dnt=1 link shipped. */
export const ANALYTICS_COOKIE_DECLINED = '1';
/** `plot_dnt=0` is the explicit yes a consent region needs. */
export const ANALYTICS_COOKIE_ALLOWED = '0';
export const ANALYTICS_CHOICE_MAX_AGE = 31536000; // one year, in seconds

/** @typedef {'allowed' | 'declined'} AnalyticsChoice */

/**
 * Zones outside `Europe/` where EU, EEA or UK data law still applies: Cyprus,
 * Spain's and Portugal's Atlantic islands and African cities, Iceland,
 * Norway's Arctic islands, and France's overseas regions. Lowercase.
 */
const CONSENT_ZONES = new Set([
  'africa/ceuta',
  'america/cayenne',
  'america/guadeloupe',
  'america/marigot',
  'america/martinique',
  'arctic/longyearbyen',
  'asia/famagusta',
  'asia/nicosia',
  'atlantic/azores',
  'atlantic/canary',
  'atlantic/jan_mayen',
  'atlantic/madeira',
  'atlantic/reykjavik',
  'indian/mayotte',
  'indian/reunion',
  // Older names some systems still report for the zones above and for Europe.
  'cet', 'eet', 'met', 'wet',
  'eire', 'gb', 'gb-eire', 'iceland', 'poland', 'portugal',
  // Says nothing about where the device is, so ask.
  'utc', 'gmt', 'uct', 'universal', 'zulu', 'greenwich',
]);

/**
 * Whether a device in this time zone is asked before analytics starts.
 *
 * Every `Europe/` zone counts, which also takes in countries outside the EU,
 * EEA, UK and Switzerland (Turkey, Ukraine, Serbia and others). Asking someone
 * who did not strictly need asking costs a click; not asking someone who did
 * is the thing this exists to prevent.
 *
 * @param {unknown} timeZone an IANA zone name, e.g. `Europe/Berlin`
 * @returns {boolean}
 */
export function isConsentTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return true;
  const zone = timeZone.toLowerCase();
  if (zone.indexOf('europe/') === 0 || zone.indexOf('etc/') === 0) return true;
  return CONSENT_ZONES.has(zone);
}

/**
 * The device's time zone setting, or null when it cannot be read.
 * @returns {string | null}
 */
export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * The saved answer in a `document.cookie` string, or null when there is none.
 * @param {string | null | undefined} cookieString
 * @returns {AnalyticsChoice | null}
 */
export function readAnalyticsChoice(cookieString) {
  const match = /(?:^|; )plot_dnt=([01])(?:;|$)/.exec(cookieString || '');
  if (!match) return null;
  return match[1] === ANALYTICS_COOKIE_DECLINED ? 'declined' : 'allowed';
}

/**
 * The `document.cookie` assignment that saves an answer. On theplot.tv and
 * its subdomains the cookie is shared; anywhere else (localhost, a preview)
 * it stays on that host, where analytics never runs anyway.
 *
 * @param {AnalyticsChoice} choice
 * @param {string} hostname
 * @returns {string}
 */
export function analyticsChoiceCookie(choice, hostname) {
  const value = choice === 'allowed' ? ANALYTICS_COOKIE_ALLOWED : ANALYTICS_COOKIE_DECLINED;
  const shared = hostname === 'theplot.tv' || /\.theplot\.tv$/.test(hostname || '');
  return `${ANALYTICS_CHOICE_COOKIE}=${value}; ${shared ? 'domain=.theplot.tv; ' : ''}path=/; max-age=${ANALYTICS_CHOICE_MAX_AGE}`;
}

/**
 * What to do for this device.
 *
 * - `enabled`: analytics may run now.
 * - `needsPrompt`: nobody has answered yet and the region requires a yes, so
 *   ask. Analytics is off while the question is open.
 *
 * A browser that sends the Global Privacy Control signal
 * (`navigator.globalPrivacyControl === true`) and has no saved answer is
 * treated as a no, in every region, and is not asked. A saved answer still
 * wins, so someone who turns analytics on from the privacy page keeps it on.
 *
 * @param {{ choice: AnalyticsChoice | null, timeZone: unknown, globalPrivacyControl?: boolean }} input
 * @returns {{ enabled: boolean, needsPrompt: boolean }}
 */
export function analyticsDecision({ choice, timeZone, globalPrivacyControl = false }) {
  if (choice === 'declined') return { enabled: false, needsPrompt: false };
  if (choice === 'allowed') return { enabled: true, needsPrompt: false };
  if (globalPrivacyControl === true) return { enabled: false, needsPrompt: false };
  const consentRegion = isConsentTimeZone(timeZone);
  return { enabled: !consentRegion, needsPrompt: consentRegion };
}

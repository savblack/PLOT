/* The analytics question for people in the EU, the EEA, the UK and
   Switzerland, and the switch that changes the answer later.

   Web: apps/web/src/components/AnalyticsConsent.jsx (the card) and the
   privacy page. iPhone: the first-open sheet and the Settings switch.

   The marketing site shows the same card and the same "Analytics preferences"
   box from plain scripts that cannot import this file
   (apps/website/js/analytics-consent.js and analytics-choice.js).
   apps/web/tests/unit/analyticsGateParity.test.js holds their wording to this
   module, so reword here first and copy the change across.

   Standard cookie-banner wording, asked for by Savannah on 2026-12-13 in
   place of the first draft. "Cookies" here covers local storage too: PostHog
   keeps its identifier in both, and the privacy page says so. Both buttons carry the same
   weight on purpose: neither answer is the easy one. */
import { COMMON } from './common.js';

export const ANALYTICS_CONSENT = {
  // Screen-reader name for the card's region.
  label: 'Analytics',
  title: 'We use cookies',
  bodyWhy: 'We use cookies to understand how Plot is used and to improve it.',
  bodyChoice: 'You can accept or decline analytics cookies.',
  // iPhone (on hold, not shipped): an app has no cookies, so it keeps its own
  // wording. Not yet revised to match the banner above.
  appTitle: 'OK if Plot counts how you use the app?',
  appBodyWhy: 'Analytics shows us which screens work and what breaks.',
  accept: 'Accept',
  decline: 'Decline',
  // The app's one "Privacy Policy" label: read from common, not retyped here.
  privacyLink: COMMON.privacyPolicy,
  accepted: 'Analytics cookies are on.',
  declined: 'Analytics cookies are off.',
  // The box on the privacy page.
  preferences: 'Analytics preferences',
  offStatus: 'Analytics cookies are off in this browser. Plot is not counting your visits or recording sessions.',
  turnOn: 'Turn analytics on',
  onStatus: 'Analytics cookies are on in this browser. You can turn them off at any time.',
  turnOff: 'Turn analytics off',
  // iPhone Settings, under "Your data".
  shareSwitch: 'Share analytics with Plot',
};

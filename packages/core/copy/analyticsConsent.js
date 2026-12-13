/* The analytics question for people in the EU, the EEA, the UK and
   Switzerland, and the switch that changes the answer later.

   Web: apps/web/src/components/AnalyticsConsent.jsx (the card) and the
   privacy page. iPhone: the first-open sheet and the Settings switch.

   The marketing site shows the same card and the same "Analytics preferences"
   box from plain scripts that cannot import this file
   (apps/website/js/analytics-consent.js and analytics-choice.js).
   apps/web/tests/unit/analyticsGateParity.test.js holds their wording to this
   module, so reword here first and copy the change across.

   Wording approved by Savannah on 2026-12-13. Both buttons carry the same
   weight on purpose: neither answer is the easy one. */
export const ANALYTICS_CONSENT = {
  // Screen-reader name for the card's region.
  label: 'Analytics',
  // Web and the marketing site: the visit is what gets counted.
  title: 'OK if Plot counts your visit?',
  bodyWhy: 'Analytics shows us which pages work and what breaks.',
  bodyOff: 'It stays off unless you say yes.',
  // iPhone: there is no "visit" and no "page" in an app.
  appTitle: 'OK if Plot counts how you use the app?',
  appBodyWhy: 'Analytics shows us which screens work and what breaks.',
  allow: 'Allow',
  decline: 'No thanks',
  whatWeCollect: 'What we collect',
  allowed: 'Thanks. Analytics is on.',
  declined: 'No problem. Analytics stays off.',
  // The box on the privacy page.
  preferences: 'Analytics preferences',
  offStatus: 'Analytics is off in this browser. Plot is not counting your visits or recording sessions.',
  turnOn: 'Turn analytics on',
  onStatus: 'Analytics is on in this browser. You can turn it off at any time.',
  turnOff: 'Turn analytics off',
  // iPhone Settings, under "Your data".
  shareSwitch: 'Share analytics with Plot',
};

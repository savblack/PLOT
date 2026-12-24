/**
 * The page opened from the Unsubscribe link in the lifecycle emails (the
 * welcome, then tips over the first month): /email/unsubscribe in the web app.
 * It turns off "Tips and updates" (settingsView.lifecycleEmails) and nothing
 * else, so it names only that. The digest has its own page and its own words
 * (newsletterUnsubscribe.js).
 */
export const EMAIL_UNSUBSCRIBE = Object.freeze({
  title: 'Stop tips and updates?',
  body: "You won't get Plot's tips and updates by email any more. Emails about your account, like password resets and receipts, still arrive.",
  button: 'Unsubscribe',
  working: 'Unsubscribing',
  doneTitle: 'Unsubscribed',
  doneBody: "You won't get tips or updates from Plot again. You can turn them back on in Settings anytime.",
  invalidTitle: 'This link is not valid',
  invalidBody: 'It may be incomplete or out of date. You can also turn tips and updates off in Settings.',
  errorTitle: 'We couldn’t do that',
  errorBody: 'Please check your connection and try again.',
  home: 'Go to Plot',
});

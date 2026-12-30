// Shared copy: used by the web app and mobile's app/(auth)/index.tsx.
// Lives in @plot/core/copy so the two platforms can't drift word by word;
// apps/web/src/copy/authPage.js re-exports it so src/copy stays the single place
// the web app and the Storybook Content page look for copy.

// Matches Supabase Auth's minimum password length for production (Email provider
// settings) and the check in supabase/functions/signup-bypass/index.ts. Change all three together.
export const MIN_PASSWORD_LENGTH = 8;

export const AUTH_PAGE = {
  incorrectCredentials: 'Oops! Incorrect email or password.',
  activationEmailWaiting: '__warning__Almost in! Your activation email is waiting in your inbox.',
  accountAlreadyExists: 'An account with this email already exists. Try signing in instead.',
  weakPassword: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  invalidEmail: 'Please enter a valid email address.',
  rateLimited: 'Too many attempts. Please wait a moment and try again.',
  // Same sentence as LINK_WITHDRAWN_ERROR in supabase/functions/_shared/signupMagicLink.ts.
  linkWithdrawn: 'We emailed a sign-in link, then had to cancel it because we could not secure the account. Please try again.',
  // Same sentence as LINK_WITHDRAW_FAILED_ERROR in supabase/functions/_shared/signupMagicLink.ts.
  linkWithdrawFailed: 'We emailed a sign-in link, but we could not secure the account or cancel that link. Do not open it.',

  heading: {
    signup: 'Create your account',
    login: 'Welcome back',
    forgot: 'Reset your password',
  },
  // The line under the logo on the sign-in screen (web poster shelf, iPhone wordmark).
  tagline: 'Your personal media library',
  // Label over the poster shelf beside the sign-in, sign-up and sign-out forms.
  newThisWeek: 'New this week',
  subheading: {
    signup: 'Keep track of everything you watch, read, play and listen to.',
    login: 'Good to see you again.',
    forgot: "We'll send a link to your inbox.",
  },
  submitLabel: {
    signup: 'Create account',
    login: 'Sign in',
    forgot: 'Send reset link',
  },

  passwordPlaceholder: {
    signup: `At least ${MIN_PASSWORD_LENGTH} characters`,
    login: 'Your password',
  },
  emailLabel: 'Email',
  passwordLabel: 'Password',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  forgotPassword: 'Forgot password?',
  continueWithApple: 'Continue with Apple',
  continueWithGoogle: 'Continue with Google',
  socialDivider: 'or',
  // Try before sign-up: the signup page as the visitor reaches it from the
  // theplot.tv homepage with titles already picked. Web only; the flow starts
  // on the website, so the iPhone app has no counterpart.
  tryList: {
    badge: (count) => `${count} on your list`,
    heading: 'Nice picks. Keep them.',
    subheading: "Make a free account and they'll be waiting in your Plot.",
    socialDivider: 'Or use your email',
    submitLabel: 'Save my list',
    note: 'Free. No credit card needed. Your picks stay on this device until you save them.',
    notNow: 'Not now, keep browsing',
  },
  appleSignInFailed: "We couldn't sign you in with Apple. Please try again.",
  googleSignInFailed: "We couldn't sign you in with Google. Please try again.",

  // Split around the emailed {email}, which the page renders inside <strong>.
  almostThereTitle: 'Almost there!',
  almostThereBefore: 'We sent a confirmation link to ',
  almostThereAfter: '. Click it to activate your account, then come back to sign in.',
  linkSentTitle: 'Link sent',
  linkSentBefore: 'Check ',
  linkSentAfter: "for a password reset link. It'll expire in an hour.",
  checkInboxTitle: 'Check your inbox',
  checkInboxBefore: 'We sent a one-time sign-in link to ',
  checkInboxAfter: "Open it on this device and you're straight in, no password needed.",
  // Mobile's in-app inbox step (replaces the "Almost there!" alert). The email
  // carries a link that opens the app and a numeric code for when the link
  // is opened somewhere else; both land here.
  inbox: {
    title: 'Check your inbox',
    signupBefore: 'We sent a confirmation link to ',
    magicBefore: 'We sent a sign-in link to ',
    after: '. Open it on this phone and you are straight in, or enter the code from the email below.',
    codeLabel: 'Code from the email',
    codePlaceholder: 'Code',
    confirm: 'Confirm',
    confirming: 'Confirming',
    invalidCode: 'That code did not match. Check the newest email and try again.',
    expiredCode: 'That code has expired. Resend and use the newest one.',
    resent: 'Sent. Check your inbox again.',
    differentEmail: 'Use a different email',
  },

  backToSignIn: 'Back to sign in',
  signInCancelled: "Sign-in cancelled. You can try again whenever you're ready.",
  back: 'Back',
  magicLinkInstead: 'Email me a magic link instead',
  resendPrompt: "Didn't get it? Check spam or",
  resendState: {
    sending: 'sending',
    sent: 'sent',
    error: 'try again',
    idle: 'resend',
  },
  alreadyHaveAccount: 'Already have an account?',
  signIn: 'Sign in',
  noAccountYet: "Don't have an account?",
  signUp: 'Sign up',
  // Sign up and Sign in tabs, both apps, next to the submit button. Everyone who signs up
  // gets the lifecycle emails unless they tick the box (owner decision, 24 Dec
  // 2026). The box starts unticked; ticking it is the no. "Tips and updates"
  // is the same name the Settings switch uses (settingsView.lifecycleEmails).
  signupEmailNotice: "We'll email you tips to get started and occasional updates. Unsubscribe anytime.",
  signupEmailOptOut: "Don't email me tips and updates",
  termsAgreement: 'By continuing you agree to our',
  terms: 'Terms',
  and: 'and',
  privacyPolicy: 'Privacy Policy',

  // Shown under the Turnstile widget when it errors. Login, password reset,
  // and magic link have no bypass, so the shared wording stays neutral.
  verificationFailed: 'Verification failed to load. Wait a moment and try again.',
  verificationBlocked: 'Still blocked. An ad blocker or privacy setting is the usual cause. Wait a moment and try again.',
  // Signup still submits: that attempt goes through signup-bypass.
  verificationFailedSignup: 'Verification failed to load. You can still create your account.',
  verificationBlockedSignup: 'Still blocked. An ad blocker or privacy setting is the usual cause. You can still create your account.',
  verificationRetry: 'Retry',
  // Under the submit button while the check runs, before anyone clicks.
  verificationChecking: 'Running a quick security check…',
  // Cloudflare escalated to its checkbox, which sits above the button.
  verificationTapBox: 'Tick the box above to continue.',
  // Login, reset, and magic link have no bypass. Said when the widget
  // never returns a token and the submit itself has to stop.
  verificationUnavailable: 'The security check did not finish. Wait a moment and try again.',
  // An auth request timed out or never reached the server (see
  // @plot/core/authTimeout.js). Said instead of a spinner that never stops.
  connectionFailed: "We couldn't reach Plot. Check your connection and try again.",
  // Where a deleted account lands: the sign-in page on the web, an alert on
  // iPhone (accountDeletedNotice.js).
  accountDeleted: 'Your account has been deleted.',
};

/**
 * Copy for a Turnstile failure. Signup is the only mode that can continue
 * without a token, so it is the only mode that may say the account can
 * still be created.
 *
 * @param {'signup'|'login'|'forgot'|'magic'|string} mode
 * @returns {{ failed: string, blocked: string }}
 */
export function captchaFailureCopy(mode) {
  if (mode === 'signup') {
    return {
      failed: AUTH_PAGE.verificationFailedSignup,
      blocked: AUTH_PAGE.verificationBlockedSignup,
    };
  }
  return {
    failed: AUTH_PAGE.verificationFailed,
    blocked: AUTH_PAGE.verificationBlocked,
  };
}

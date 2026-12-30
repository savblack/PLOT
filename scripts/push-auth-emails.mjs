// Brand the Supabase auth emails (confirmation, recovery, magic link, etc.)
// and push them to the hosted project via the Management API.
//
//   node scripts/push-auth-emails.mjs            # render + push
//   node scripts/push-auth-emails.mjs --render   # render to supabase/templates/ only
//   node scripts/push-auth-emails.mjs --check    # verify committed templates match (CI; no network)
//
// Auth: SUPABASE_ACCESS_TOKEN env var, or the Supabase CLI keychain entry.

import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colors } from '@plot/core/tokens.js';

const PROJECT_REF = 'mkegtssedjyqldysvzga';
const TEMPLATES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'templates');
const SITE_URL = 'https://theplot.tv';

// ── Design tokens ──
// Brand colors derive from @plot/core/tokens.js (the canonical source, enforced by
// `pnpm run tokens:marketing`). surfaceTint/accentSoft/border are email-only.
//
// The warm system (Sept 2026): cream ground, charcoal ink, the pink as a FILL
// behind charcoal text on the button. surfaceTint,
// accentSoft and border are email-only tints of the same palette.
const c = colors.light;
const dmSans = "'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const t = {
  bg: c.bg,
  surface: c.surfaceSunken,
  surfaceTint: '#FFF1F7',
  textPrimary: c.textPrimary,
  textSecondary: c.textSecondary,
  textMuted: c.textMuted,
  border: '#E6DFD3',
  accent: c.accentText,
  accentFill: c.accentFill,
  accentSoft: '#F7C7D3',
  display: "'Gabarito', 'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
  serif: "'Gabarito', 'DM Sans', Helvetica, Arial, sans-serif",
  siteSans: dmSans,
  sans: dmSans,
};

const button = (href, label) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin: 0 auto;">
  <tr>
    <td style="border-radius: 9999px; background-color: ${t.accentFill};">
      <a href="${href}" target="_blank" style="display: inline-block; padding: 13px 30px; font-family: ${t.siteSans}; font-size: 14px; font-weight: 500; color: ${t.textPrimary}; text-decoration: none; border-radius: 9999px; line-height: 1.2;">${label}</a>
    </td>
  </tr>
</table>`;

const fallbackLink = (href) => `
<p style="margin: 28px 0 0; font-family: ${t.sans}; font-size: 12px; line-height: 1.6; color: ${t.textMuted}; text-align: center;">
  Prefer to paste the link manually?<br>
  <a href="${href}" target="_blank" style="color: ${t.textMuted}; text-decoration: underline; word-break: break-all;">${href}</a>
</p>`;

// The six-digit code, for the mobile app's inbox step: a link opened on a
// different device than the one that signed up cannot sign that device in, so
// the app also accepts the code typed by hand. {{ .Token }} is the same OTP
// the link carries, and Supabase only renders it when the template asks.
const codeBlock = (lead) => `
<p style="margin: 28px 0 0; font-family: ${t.sans}; font-size: 12px; line-height: 1.6; color: ${t.textMuted}; text-align: center;">${lead}</p>
<p style="margin: 8px 0 0; text-align: center;">
  <span style="font-family: 'SF Mono', Menlo, Consolas, monospace; font-size: 26px; letter-spacing: 8px; color: ${t.textPrimary};">{{ .Token }}</span>
</p>`;

// A short practical line under the button. Plain muted text: the tinted,
// pink-bordered box it used to sit in was removed on 30 Dec 2026 (Savannah).
const noteBlock = (note) => note ? `
<p style="margin: 22px 0 0; font-family: ${t.sans}; font-size: 12px; line-height: 1.65; color: ${t.textMuted}; text-align: center;">${note}</p>` : '';

// The drawn logo, the same image the lifecycle emails use
// (apps/web/workers/lifecycle-mail/emails/shell.mjs). Typed text in Gabarito
// fell back to a system font in clients that block web fonts, so it never
// looked like the logo. The alt text keeps the brand readable when images are off.
const wordmark = () => `
<a href="${SITE_URL}" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://app.theplot.tv/logo-email.png?v=2" width="65" height="36" alt="Plot" style="display: block; margin: 0 auto; width: 65px; height: 36px; border: 0; outline: none; text-decoration: none; font-family: ${t.display}; font-size: 28px; font-weight: 700; color: ${t.textPrimary};"></a>`;

const layout = ({ preheader, heading, intro, content, note, safety }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Plot</title>
  <!--[if !mso]><!-->
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=Gabarito:wght@700&display=swap" rel="stylesheet">
  <!--<![endif]-->
</head>
<body style="margin: 0; padding: 0; background-color: ${t.bg};">
  <div style="display: none; max-height: 0; overflow: hidden; mso-hide: all;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${t.bg};">
    <tr>
      <td align="center" style="padding: 48px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 480px;">

          <tr>
            <td align="center" style="padding: 0 0 28px;">
              ${wordmark()}
            </td>
          </tr>

          <tr>
            <td style="background-color: ${t.surface}; border: 1px solid ${t.border}; border-radius: 16px; padding: 40px 36px; text-align: center;">
              <h1 style="margin: 0 0 14px; font-family: ${t.display}; font-weight: 700; font-size: 26px; line-height: 1.15; letter-spacing: -0.03em; color: ${t.textPrimary};">${heading}</h1>
              <p style="margin: 0 0 28px; font-family: ${t.sans}; font-size: 15px; line-height: 1.65; color: ${t.textSecondary};">${intro}</p>
              ${content}
              ${noteBlock(note)}
            </td>
          </tr>

          <tr>
            <td align="center" style="padding: 28px 24px 0;">
              <p style="margin: 0; font-family: ${t.sans}; font-size: 12px; line-height: 1.6; color: ${t.textMuted};">${safety}</p>
              <!-- Footer, shaped like the lifecycle emails' (apps/web/workers/lifecycle-mail/emails/shell.mjs):
                   links, a short hairline, then who sends it. Restyled 30 Dec 2026 (Savannah). -->
              <p style="margin: 20px 0 0; font-family: ${t.sans}; font-size: 13px; line-height: 20px; font-weight: 600; color: ${t.textPrimary};">
                <a href="${SITE_URL}" target="_blank" style="color: ${t.textPrimary}; text-decoration: none;">theplot.tv</a>
                &middot;
                <a href="https://app.theplot.tv" target="_blank" style="color: ${t.textPrimary}; text-decoration: none;">Open the app</a>
              </p>
              <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin: 16px auto;"><tr><td width="48" height="1" style="width: 48px; height: 1px; line-height: 1px; font-size: 0; background-color: ${t.border};">&nbsp;</td></tr></table>
              <p style="margin: 0; font-family: ${t.sans}; font-size: 11px; line-height: 17px; color: ${t.textMuted};">
                Plot is a product of Susumu House.<br>Level 1, 63-73 Ann Street, Surry Hills, NSW 2010, Australia
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

// ── The six auth emails. {{ .X }} placeholders are Supabase Go-template vars. ──

// Auth links carry the one-time token as `token_hash` and point straight at the
// app's callback, instead of {{ .ConfirmationURL }} which round-trips through
// Supabase's /auth/v1/verify and lands back as `?code=`. Under PKCE (see
// apps/web/src/main.jsx) a code can only be exchanged by the browser holding the
// verifier, so a magic link or password reset opened on a different device than
// the one that requested it would fail — the common case, not an edge case.
// token_hash goes through verifyOtp, which needs no verifier and works under
// both flows. utils/authCallback.js handles it.
//
// {{ .RedirectTo }} is the per-request emailRedirectTo the app passes, so local
// and preview origins keep receiving their own links; {{ .SiteURL }} is the
// fallback for dashboard-initiated sends that carry no redirect.
const authUrl = (type) =>
  '{{ if .RedirectTo }}{{ .RedirectTo }}{{ else }}{{ .SiteURL }}/auth/callback{{ end }}'
  + `?token_hash={{ .TokenHash }}&amp;type=${type}`;

const emails = {
  confirmation: {
    subject: 'Confirm your email for Plot',
    file: 'confirmation.html',
    html: layout({
      preheader: 'One click and your personal media library is ready.',
      heading: 'Welcome',
      intro: "Confirm your email to start building your library: save, rate and line up what to watch, read or play next.",
      content: button(authUrl('signup'), 'Confirm email') + codeBlock('In the app? Enter this code instead:') + fallbackLink(authUrl('signup')),
      safety: "Didn't sign up for Plot? You can safely ignore this email.",
    }),
  },
  recovery: {
    subject: 'Reset your Plot password',
    file: 'recovery.html',
    html: layout({
      preheader: 'Set a new password for your Plot account.',
      heading: 'Reset your password',
      intro: 'We received a request to reset your Plot password. If that was you, set a new one below.',
      content: button(authUrl('recovery'), 'Set a new password') + fallbackLink(authUrl('recovery')),
      note: 'For security, only use the latest reset email you requested.',
      safety: "Didn't request this? You can safely ignore this email, your password won't change.",
    }),
  },
  magic_link: {
    subject: 'Your Plot sign-in link',
    file: 'magic-link.html',
    html: layout({
      preheader: 'Your one-time sign-in link for Plot.',
      heading: 'Sign in',
      intro: "Here's your one-time sign-in link. It only works once and expires in an hour.",
      content: button(authUrl('magiclink'), 'Sign in') + codeBlock('In the app? Enter this code instead:') + fallbackLink(authUrl('magiclink')),
      note: 'If you requested multiple sign-in links, use the newest one.',
      safety: "Didn't try to sign in? You can safely ignore this email.",
    }),
  },
  email_change: {
    subject: 'Confirm your new Plot email',
    file: 'email-change.html',
    html: layout({
      preheader: 'Confirm the new email address for your Plot account.',
      heading: 'Confirm your new email',
      intro: 'Follow the link below to update the email on your Plot account from {{ .Email }} to {{ .NewEmail }}.',
      content: button(authUrl('email_change'), 'Confirm change') + fallbackLink(authUrl('email_change')),
      note: 'Nothing changes until you confirm this new address.',
      safety: "Didn't request this change? You can safely ignore this email.",
    }),
  },
  invite: {
    subject: "You're invited to Plot",
    file: 'invite.html',
    html: layout({
      preheader: 'Your personal media library.',
      heading: "You're invited",
      intro: "You’ve been invited to join Plot, your personal media library.",
      content: button(authUrl('invite'), 'Accept invite') + fallbackLink(authUrl('invite')),
      note: 'Open the invite, set up your account, and start building your library.',
      safety: "Not expecting this invite? You can safely ignore this email.",
    }),
  },
  reauthentication: {
    subject: 'Your Plot confirmation code',
    file: 'reauthentication.html',
    html: layout({
      preheader: 'Your one-time confirmation code.',
      heading: "Confirm it's you",
      intro: 'Enter this code in Plot to confirm your identity before finishing this action. It expires in an hour.',
      content: `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center" style="background-color: ${t.bg}; border-radius: 12px; padding: 18px 12px;">
      <span style="font-family: 'SF Mono', Menlo, Consolas, monospace; font-size: 26px; letter-spacing: 8px; color: ${t.textPrimary};">{{ .Token }}</span>
    </td>
  </tr>
</table>`,
      note: 'Use this code to finish signing in or confirming your action in Plot.',
      safety: "Didn't request a code? You can safely ignore this email.",
    }),
  },
};

// The committed copies in supabase/templates/ carry a "generated" note so nobody
// hand-edits them. The note is added after the doctype and is not pushed to Supabase.
const GENERATED_NOTE = '<!-- GENERATED by scripts/push-auth-emails.mjs. Edit that file, then run `node scripts/push-auth-emails.mjs --render`. `pnpm run emails:check` fails CI if this copy is stale. -->\n';
const committedCopy = (html) => html.replace(/^<!doctype html>\n/, (d) => d + GENERATED_NOTE);

// ── --check: verify committed templates match this generator (CI, no network) ──
if (process.argv.includes('--check')) {
  const drift = [];
  for (const { file, html } of Object.values(emails)) {
    let existing = null;
    try { existing = readFileSync(join(TEMPLATES_DIR, file), 'utf8'); } catch { existing = null; }
    if (existing !== committedCopy(html)) drift.push(file);
  }
  if (drift.length) {
    console.error(`✗ supabase/templates out of sync with push-auth-emails.mjs: ${drift.join(', ')}`);
    console.error('  Regenerate with: node scripts/push-auth-emails.mjs --render');
    process.exit(1);
  }
  console.log(`✓ auth email templates in sync (${Object.keys(emails).length})`);
  process.exit(0);
}

// ── Render to supabase/templates/ for review ──
mkdirSync(TEMPLATES_DIR, { recursive: true });
for (const { file, html } of Object.values(emails)) {
  writeFileSync(join(TEMPLATES_DIR, file), committedCopy(html));
}
console.log(`Rendered ${Object.keys(emails).length} templates to supabase/templates/`);

if (process.argv.includes('--render')) process.exit(0);

// ── Push to the hosted project ──
const keychainToken = () => {
  const raw = execFileSync('security', ['find-generic-password', '-s', 'Supabase CLI', '-a', 'supabase', '-w'], {
    encoding: 'utf8',
  }).trim();
  return raw.startsWith('go-keyring-base64:')
    ? Buffer.from(raw.slice('go-keyring-base64:'.length), 'base64').toString()
    : raw;
};
const token = process.env.SUPABASE_ACCESS_TOKEN || keychainToken();

const body = {};
for (const [key, { subject, html }] of Object.entries(emails)) {
  body[`mailer_subjects_${key}`] = subject;
  body[`mailer_templates_${key}_content`] = html;
}

const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
if (!res.ok) throw new Error(`Management API ${res.status}: ${await res.text()}`);
console.log('Pushed auth email templates to project', PROJECT_REF);

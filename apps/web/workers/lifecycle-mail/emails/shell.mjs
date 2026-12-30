// The lifecycle emails' HTML shell: header image, fonts, footer, social icons
// and mobile rules. Copied from the live Brevo lifecycle templates (11 to 14)
// on 2026-12-22, so the new set looks the same in an inbox. One difference:
// the footer says "Susumu House", the casing chosen on 2026-12-15, where the
// old templates say "SUSUMU HOUSE". Only the hidden preview line and the body between the header and the
// footer change per email. Do not restyle it here without checking a real
// inbox: email clients ignore most CSS, which is why every style is inline.
//
// The footer's Unsubscribe link is {{ params.UNSUBSCRIBE_URL }}: the signed
// link from supabase/functions/_shared/emailUnsubscribe.js, which both senders
// (this Worker, and notify-signup for the welcome) pass with every send along
// with a one-click List-Unsubscribe header. It turns off tips and updates
// (profiles.lifecycle_emails, the same switch as Settings) and nothing else,
// so password resets and receipts still arrive. Until 24 Dec 2026 it was
// Brevo's own {{ unsubscribe }} tag, which the Premium welcome still uses:
// that email is the subscription confirmation, sent by stripe-webhook, and is
// unchanged here.

const HEAD = `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<link href="https://fonts.googleapis.com/css2?family=Gabarito:wght@600;700&family=DM+Sans:wght@400;600&display=swap" rel="stylesheet">
<style>:root{color-scheme:light only;} @media (max-width:620px){.wrap{width:100%!important;} .pad{padding-left:24px!important;padding-right:24px!important;} .h{font-size:22px!important;line-height:28px!important;}} @media (max-width:480px){ .fcol{display:block!important;width:100%!important;text-align:center!important;} .fic{padding-top:16px!important;} .ict{float:none!important;margin:0 auto!important;} .ict td{padding:0 8px!important;} .fft,.fft p{text-align:center!important;} .fdiv{float:none!important;margin:16px auto!important;}}</style></head>
<body style="margin:0;padding:0;background:#F8F2EA;" bgcolor="#F8F2EA">`;

const PREVIEW_OPEN = '<span style="display:none;max-height:0;overflow:hidden;opacity:0;">';

const BEFORE_BODY = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F8F2EA" style="background:#F8F2EA;"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFCF7" style="width:600px;max-width:600px;background:#FFFCF7;border:1px solid #e6dfd3;border-radius:24px;">
<tr><td class="pad" align="center" style="padding:32px 40px 8px;text-align:center;"><a href="https://theplot.tv" style="text-decoration:none;"><img src="https://app.theplot.tv/logo-email.png?v=2" width="65" height="36" alt="Plot" style="display:block;margin:0 auto;width:65px;height:36px;border:0;outline:none;text-decoration:none;font-family:'Gabarito', 'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;font-size:28px;font-weight:700;color:#292924;"></a></td></tr>
<tr><td class="pad" style="padding:24px 40px 4px;">`;

const footer = (notice) => `</td></tr>
<tr><td class="pad fft" align="left" bgcolor="#F1E9DC" style="text-align:left;padding:32px 40px 32px;background:#F1E9DC;border-radius:0 0 24px 24px;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;color:#6B655D;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="fcol" align="left" valign="middle" style="text-align:left;vertical-align:middle;"><p style="margin:0;font-family:'Gabarito', 'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;font-size:16px;line-height:22px;font-weight:700;letter-spacing:-0.02em;color:#292924;">Everything you&#39;ve loved.<br>Everything you want to get to next.</p></td>
<td class="fcol fic" align="right" valign="middle" style="text-align:right;vertical-align:middle;"><table class="ict" role="presentation" align="right" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 0 auto;"><tr><td style="padding:0 0 0 16px;"><a href="https://www.instagram.com/theplottv" style="text-decoration:none;"><img src="https://app.theplot.tv/email/icon-instagram.png" width="24" height="24" alt="Plot on Instagram" style="display:block;width:24px;height:24px;border:0;outline:none;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:11px;color:#6B655D;"></a></td><td style="padding:0 0 0 16px;"><a href="https://www.threads.net/@theplottv" style="text-decoration:none;"><img src="https://app.theplot.tv/email/icon-threads.png" width="24" height="24" alt="Plot on Threads" style="display:block;width:24px;height:24px;border:0;outline:none;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:11px;color:#6B655D;"></a></td><td style="padding:0 0 0 16px;"><a href="https://x.com/theplottv" style="text-decoration:none;"><img src="https://app.theplot.tv/email/icon-x.png" width="24" height="24" alt="Plot on X" style="display:block;width:24px;height:24px;border:0;outline:none;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:11px;color:#6B655D;"></a></td></tr></table></td>
</tr></table>
<p class="fl" style="text-align:center;margin:20px 0 0;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:14px;line-height:20px;font-weight:600;color:#292924;"><a href="https://theplot.tv" style="color:#292924;text-decoration:none;">theplot.tv</a> &middot; <a href="https://app.theplot.tv" style="color:#292924;text-decoration:none;">Open the app</a></p>
<table class="fdiv" role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto;"><tr><td width="48" height="1" bgcolor="#e6dfd3" style="width:48px;height:1px;line-height:1px;font-size:0;background:#e6dfd3;">&nbsp;</td></tr></table>
${notice}
<p style="text-align:center;margin:0;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:11px;line-height:17px;color:#6B655D;">Plot is a product of Susumu House.<br>Level 1, 63-73 Ann Street, Surry Hills, NSW 2010, Australia</p></td></tr>
</table></td></tr></table></body></html>`;

const NOTICE_STYLE = "text-align:center;margin:0 0 8px;font-family:'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:12px;line-height:19px;color:#6B655D;";
const LINK_STYLE = 'color:#6B655D;text-decoration:underline;';

/** Why this email arrived, and the way out. */
export const NOTICES = {
  // The welcome and day 2 to day 30. Says what the link turns off.
  tips: `<p style="${NOTICE_STYLE}">You&#39;re getting this because you signed up for Plot.<br>Don&#39;t want tips and updates? <a href="{{ params.UNSUBSCRIBE_URL }}" style="${LINK_STYLE}">Unsubscribe</a> or turn them off in Settings anytime.</p>`,
  // The Premium welcome, word for word what every template said before.
  legacy: `<p style="${NOTICE_STYLE}">You&#39;re getting this because you signed up for Plot.<br>Need a break from these? <a href="{{ unsubscribe }}" style="${LINK_STYLE}">Unsubscribe</a> anytime.</p>`,
};

/**
 * @param {{ preview: string, body: string, notice?: keyof typeof NOTICES }} parts
 *   `preview` is already HTML-escaped text; `body` is the HTML between the
 *   header and the footer.
 * @returns {string}
 */
export function shell({ preview, body, notice = 'tips' }) {
  return `${HEAD}${PREVIEW_OPEN}${preview}</span>${BEFORE_BODY}${body}${footer(NOTICES[notice])}`;
}

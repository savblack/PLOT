/**
 * The one urgent email.
 *
 * Plot sends its owner exactly two kinds of automated message: this email,
 * straight away, for the short list of things that cannot wait, and one weekly
 * report for everything else (docs/ops/monitoring.md has the list). Every
 * urgent email is built here, so they all read the same way: what happened,
 * whether people using Plot are affected, what was already done
 * automatically, and what, if anything, she needs to do.
 *
 * Plain JavaScript with no platform APIs, because three runtimes import it:
 *   - the Cloudflare Workers (apps/web/workers/<name>/src), by relative path
 *   - the edge functions (Deno), from ../_shared/urgentEmail.js
 *   - .github/scripts/urgent-email.sh, through Node on the Actions runner
 *
 * The reader has no development background. Write every field as a plain
 * sentence. Names of tables, functions, status codes and commit ids belong in
 * `detail`, which is printed small at the bottom for whoever does the fix.
 * No em dashes (AGENTS.md copy rule); the tests check.
 */

export const URGENT_PREFIX = 'Plot urgent: ';

export const URGENT_LABELS = {
  happened: 'What happened',
  users: 'Are people using Plot affected',
  automatic: 'What was done automatically',
  todo: 'What you need to do',
  detail: 'For whoever fixes it',
};

export const NOTHING_AUTOMATIC = 'Nothing. This one needs a person.';
export const NOTHING_TO_DO = 'Nothing.';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** One line, no control characters, so nothing can add a header to the email. */
function oneLine(value) {
  return String(value ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function httpsLink(link) {
  if (!link) return null;
  try {
    const url = new URL(String(link));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} parts  Every field is plain text. It is escaped here.
 * @param {string} parts.headline   Ends the subject, after "Plot urgent: ".
 * @param {string} parts.happened   What happened, in everyday words.
 * @param {string} parts.users      Whether people using Plot are affected, and how.
 * @param {string} [parts.automatic] What automation already did about it.
 * @param {string} [parts.todo]      What she needs to do. Defaults to "Nothing."
 * @param {string} [parts.detail]    Technical detail for whoever does the fix.
 * @param {string} [parts.link]      An https link to the evidence (a run, a dashboard).
 * @param {string} [parts.linkLabel]
 * @returns {{ subject: string, html: string, text: string }}
 */
export function urgentEmail({ headline, happened, users, automatic, todo, detail, link, linkLabel }) {
  for (const [name, value] of Object.entries({ headline, happened, users })) {
    if (!oneLine(value)) throw new Error(`urgentEmail: ${name} is required`);
  }
  const rows = [
    [URGENT_LABELS.happened, oneLine(happened)],
    [URGENT_LABELS.users, oneLine(users)],
    [URGENT_LABELS.automatic, oneLine(automatic) || NOTHING_AUTOMATIC],
    [URGENT_LABELS.todo, oneLine(todo) || NOTHING_TO_DO],
  ];
  const href = httpsLink(link);
  const label = oneLine(linkLabel) || 'Open the record';
  const small = oneLine(detail);

  const html =
    rows.map(([k, v]) => `<p><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</p>`).join('') +
    (small || href
      ? '<p style="color:#666;font-size:13px">' +
        (small ? `${escapeHtml(URGENT_LABELS.detail)}: ${escapeHtml(small)}` : '') +
        (small && href ? '<br>' : '') +
        (href ? `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : '') +
        '</p>'
      : '');
  const text =
    rows.map(([k, v]) => `${k}: ${v}`).join('\n\n') +
    (small ? `\n\n${URGENT_LABELS.detail}: ${small}` : '') +
    (href ? `\n\n${label}: ${href}` : '');

  return { subject: `${URGENT_PREFIX}${oneLine(headline)}`, html, text };
}

/**
 * Send one urgent email through Resend. Never throws: a watcher that crashes
 * on a mail fault stops watching.
 *
 * @param {{ apiKey?: string, from?: string, to?: string }} config
 * @param {Parameters<typeof urgentEmail>[0]} parts
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ sent: boolean, error?: string }>}
 */
export async function sendUrgentEmail({ apiKey, from, to }, parts, fetchImpl = fetch) {
  const { subject, html, text } = urgentEmail(parts);
  if (!apiKey || !from || !to) {
    console.error('URGENT EMAIL not sent, the mail settings are missing:', subject);
    return { sent: false, error: 'mail settings missing' };
  }
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      // Status only: a Resend validation error can echo the email's text.
      console.error('URGENT EMAIL rejected by Resend:', res.status, subject);
      return { sent: false, error: `resend ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.error('URGENT EMAIL could not reach Resend:', err?.message || err, subject);
    return { sent: false, error: 'resend unreachable' };
  }
}

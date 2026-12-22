/**
 * The feedback email: one per piece of in-app feedback, sent straight away.
 *
 * This is the third kind of automated email Plot sends its owner, next to the
 * "Plot Update:" email for things that cannot wait (urgentEmail.js) and the
 * weekly report. Its subject starts "Plot Feedback: " followed by the start of
 * what the person wrote, so the inbox line alone says what it is about.
 *
 * The reader has no development background: every line is a plain sentence.
 * The feedback record id is printed small at the bottom for whoever needs to
 * find the row. No em dashes (AGENTS.md copy rule); the tests check.
 *
 * Pure: no platform APIs, so the Deno tests can run it without a network.
 */
import { escapeHtml } from './urgentEmail.js';

export const FEEDBACK_PREFIX = 'Plot Feedback: ';
export const FEEDBACK_SNIPPET_LENGTH = 60;

/** One line, no control characters, so nothing can add a header to the email. */
function oneLine(value) {
  return String(value ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** The start of the feedback, for the subject. */
export function feedbackSnippet(message) {
  const flat = oneLine(message);
  if (!flat) return '(no message)';
  return flat.length > FEEDBACK_SNIPPET_LENGTH ? `${flat.slice(0, FEEDBACK_SNIPPET_LENGTH - 3).trimEnd()}...` : flat;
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

/** Who sent it, as one sentence. */
function whoLine({ signedIn, username, email }) {
  const name = oneLine(username);
  const address = oneLine(email);
  if (!signedIn && !address) return 'Someone who was not signed in.';
  if (name && address) return `${name} (${address})`;
  if (name) return `${name}. Plot has no email address for this feedback.`;
  if (address) return address;
  return 'A signed-in person. Plot could not find their username or email address.';
}

/**
 * @param {object} parts  Every field is plain text. It is escaped here.
 * @param {string} parts.kind        "Bug report", "Feature request" or "General feedback".
 * @param {string} parts.message     What the person wrote, in full.
 * @param {boolean} [parts.signedIn] Whether the feedback came from an account.
 * @param {string|null} [parts.username]
 * @param {string|null} [parts.email]
 * @param {string|null} [parts.platform] Shown only when the feedback row carries it.
 * @param {string|null} [parts.screen]   Shown only when the feedback row carries it.
 * @param {number} [parts.attachments]   How many screenshots came with it.
 * @param {string|null} [parts.pageUrl]  The private Notion page, when one exists.
 * @param {boolean} [parts.notionFailed] Filing in Notion failed.
 * @param {string} [parts.feedbackId]
 * @returns {{ subject: string, html: string, text: string }}
 */
export function feedbackEmail({
  kind, message, signedIn = false, username, email, platform, screen, attachments = 0, pageUrl, notionFailed = false, feedbackId,
}) {
  const body = String(message ?? '').replace(/\r\n?/g, '\n').trim() || '(They sent an empty message.)';
  const href = httpsLink(pageUrl);
  const rows = [
    ['Kind', oneLine(kind) || 'General feedback'],
    ['Who', whoLine({ signedIn, username, email })],
  ];
  if (oneLine(platform)) rows.push(['Sent from', oneLine(platform)]);
  if (oneLine(screen)) rows.push(['Screen', oneLine(screen)]);
  if (attachments > 0) {
    rows.push(['Screenshots', `${attachments} attached. ${href ? 'They are on the Notion page.' : 'They are saved with the feedback.'}`]);
  }
  const notion = href
    ? (notionFailed ? 'The Notion page exists, but its link could not be saved with the feedback.' : null)
    : 'This feedback could not be filed in Notion, so there is no page for it yet. It is saved in the database and will be filed on the next retry.';
  const small = oneLine(feedbackId) ? `Feedback record: ${oneLine(feedbackId)}` : '';

  const html =
    '<p><strong>What they wrote:</strong></p>' +
    `<p style="white-space:pre-wrap;background:#f5f4f2;border-radius:8px;padding:14px">${escapeHtml(body)}</p>` +
    rows.map(([k, v]) => `<p><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</p>`).join('') +
    (href ? `<p><a href="${escapeHtml(href)}">Open the Notion page</a></p>` : '') +
    (notion ? `<p>${escapeHtml(notion)}</p>` : '') +
    (small ? `<p style="color:#666;font-size:13px">${escapeHtml(small)}</p>` : '');
  const text =
    `What they wrote:\n${body}\n\n` +
    rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
    (href ? `\n\nOpen the Notion page: ${href}` : '') +
    (notion ? `\n\n${notion}` : '') +
    (small ? `\n\n${small}` : '');

  return { subject: `${FEEDBACK_PREFIX}${feedbackSnippet(message)}`, html, text };
}

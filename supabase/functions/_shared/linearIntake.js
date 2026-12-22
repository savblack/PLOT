/**
 * Files in-app feedback and abuse reports as Linear issues.
 *
 * One issue per database row, and the row's own id is the issue's id. Linear
 * lets the caller choose the id of a new issue, so "was this already filed?"
 * is one lookup by that id. That is what makes a retry safe: a webhook
 * delivered twice, or a create that succeeded just before the function timed
 * out, finds the issue instead of opening a second one.
 *
 * Privacy: an issue never carries the person's email address or username.
 * The builders below are the only place issue text is written, and the tests
 * check that neither can get in. The owner's email is where she sees who sent
 * it (feedbackEmail.js).
 *
 * No network call is made until a caller passes an API key from a server-side
 * secret. `fetchImpl` exists so the tests can run without a network.
 */
import {
  LINEAR_PROJECT_ID, LINEAR_TEAM_ID, LINEAR_TRIAGE_STATE_ID, feedbackLabelIds, reportLabelIds,
} from './linearConfig.js';
import { sentFromLine } from './feedbackDevice.js';

const LINEAR_ENDPOINT = 'https://api.linear.app/graphql';
export const LINEAR_TITLE_SNIPPET = 70;

const FIND_ISSUE = `query($id: ID!) {
  issues(filter: { id: { eq: $id } }, includeArchived: true, first: 1) { nodes { id identifier url } }
}`;
const CREATE_ISSUE = `mutation($input: IssueCreateInput!) {
  issueCreate(input: $input) { success issue { id identifier url } }
}`;

/**
 * One GraphQL call. A personal API key goes in the Authorization header as
 * is, with no "Bearer" in front. Linear reports most failures inside a 200
 * response, so the `errors` array is checked as well as the status.
 *
 * The thrown error never carries Linear's message: a validation error can
 * quote the text that was submitted, and this error is logged.
 */
export async function linearRequest(apiKey, query, variables, fetchImpl = fetch) {
  const res = await fetchImpl(LINEAR_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => null);
  const first = body?.errors?.[0];
  if (!res.ok || first || !body?.data) {
    const err = new Error(`Linear answered ${res.status}${first?.extensions?.code ? ` (${first.extensions.code})` : ''}`);
    err.status = res.status;
    err.code = first?.extensions?.code ?? null;
    // Which input Linear refused, when it says. Only this one word is kept.
    err.refusedState = first?.extensions?.code === 'INPUT_ERROR' && /stateId/.test(String(first?.message ?? ''));
    throw err;
  }
  return body.data;
}

/** The issue already filed for this row, or null. */
export async function findIntakeIssue(apiKey, recordId, fetchImpl = fetch) {
  const data = await linearRequest(apiKey, FIND_ISSUE, { id: recordId }, fetchImpl);
  const issue = data.issues?.nodes?.[0];
  return issue?.id && issue?.url ? { id: issue.id, identifier: issue.identifier ?? null, url: issue.url } : null;
}

/**
 * File one row. Returns the issue, whether it was just created or was already
 * there.
 *
 * @param {string} apiKey
 * @param {{ recordId: string, title: string, description: string, labelIds: string[] }} issue
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ id: string, identifier: string | null, url: string }>}
 */
export async function fileIntakeIssue(apiKey, { recordId, title, description, labelIds }, fetchImpl = fetch) {
  const existing = await findIntakeIssue(apiKey, recordId, fetchImpl);
  if (existing) return existing;

  const input = {
    id: recordId,
    teamId: LINEAR_TEAM_ID,
    projectId: LINEAR_PROJECT_ID,
    title: title.slice(0, 250),
    description,
    labelIds,
  };
  let data;
  try {
    data = await linearRequest(apiKey, CREATE_ISSUE, { input: { ...input, stateId: LINEAR_TRIAGE_STATE_ID } }, fetchImpl);
  } catch (error) {
    // Triage was switched off, or its state was replaced. Filing in the
    // team's default state beats not filing. Every other failure is real.
    if (!error?.refusedState) throw error;
    data = await linearRequest(apiKey, CREATE_ISSUE, { input }, fetchImpl);
  }
  const created = data.issueCreate?.issue;
  if (!data.issueCreate?.success || !created?.id || !created?.url) throw new Error('Linear returned no issue id or URL');
  return { id: created.id, identifier: created.identifier ?? null, url: created.url };
}

// ── Issue text ───────────────────────────────────────────────────────────────

const flat = (value) => String(value ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();

/** What a person typed, as a Markdown quote, so it cannot be mistaken for the issue's own text. */
function quoted(text) {
  const body = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  return (body || '(empty message)').split('\n').map((line) => `> ${line}`).join('\n');
}

const FEEDBACK_KINDS = { bug: 'Bug report', feature: 'Feature request', general: 'General feedback' };

/**
 * The Linear issue for one piece of feedback.
 *
 * @param {object} parts
 * @param {Record<string, unknown>} parts.row        The feedback row. Only id, type, message, user_id, user_email
 *   (as "signed in or not") and the device columns are read.
 * @param {number} [parts.screenshots]               How many screenshots came with it.
 * @param {string[]} [parts.screenshotLinks]         Signed links to the archived copies, when they could be made.
 */
export function feedbackIssue({ row, screenshots = 0, screenshotLinks = [] }) {
  const type = Object.hasOwn(FEEDBACK_KINDS, String(row.type)) ? String(row.type) : 'general';
  const message = flat(row.message);
  const snippet = message.length > LINEAR_TITLE_SNIPPET ? `${message.slice(0, LINEAR_TITLE_SNIPPET - 3).trimEnd()}...` : message;
  const lines = [
    `- Kind: ${FEEDBACK_KINDS[type]}`,
    `- Sent from: ${sentFromLine(row) ?? 'Not recorded'}`,
    // Signed in or not is all the issue says about who. No email, no username.
    `- From: ${row.user_id || row.user_email ? 'Signed-in Plot user' : 'Anonymous visitor'}`,
  ];
  if (screenshots > 0) {
    const count = `${screenshots} screenshot${screenshots === 1 ? '' : 's'}`;
    lines.push(screenshotLinks.length
      ? `- Screenshots: ${screenshotLinks.map((url, i) => `[Screenshot ${i + 1}](${url})`).join(', ')}`
      : `- Screenshots: ${count} saved with the feedback`);
  }
  lines.push(`- Feedback record: ${flat(row.id)}`);
  return {
    recordId: String(row.id),
    title: `Feedback: ${snippet || '(no message)'}`,
    description: `${quoted(row.message)}\n\n${lines.join('\n')}`,
    labelIds: feedbackLabelIds(type),
  };
}

/**
 * The Linear issue for one abuse report. It carries both account ids, as the
 * private list it replaces did: the owner cannot act on a report without
 * knowing which account it is about. Ids only, never a name or an address.
 *
 * @param {object} parts
 * @param {Record<string, unknown>} parts.row  The report row.
 * @param {string} parts.reason                The reason, in words.
 * @param {string} parts.surface               Where it was reported from, in words.
 */
export function reportIssue({ row, reason, surface }) {
  const sentFrom = sentFromLine(row);
  const lines = [
    `- Reason: ${flat(reason)}`,
    `- Reported from: ${flat(surface)}`,
    ...(sentFrom ? [`- Sent from: ${sentFrom}`] : []),
    `- Reported user: ${flat(row.reported_id)}`,
    `- Reported by: ${row.reporter_id ? flat(row.reporter_id) : 'Reporter account deleted'}`,
    `- Report record: ${flat(row.id)}`,
  ];
  const detail = String(row.detail ?? '').trim();
  return {
    recordId: String(row.id),
    title: `Report: ${flat(reason)} (${flat(surface)})`,
    description: `${detail ? quoted(detail) : 'No additional detail given.'}\n\n${lines.join('\n')}`,
    labelIds: reportLabelIds(),
  };
}

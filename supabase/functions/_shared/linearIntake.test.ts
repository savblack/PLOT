import { feedbackIssue, fileIntakeIssue, linearRequest, reportIssue } from './linearIntake.js';
import {
  LINEAR_KIND_LABEL_IDS, LINEAR_PROJECT_ID, LINEAR_SOURCE_LABEL_ID, LINEAR_TEAM_ID, LINEAR_TRIAGE_STATE_ID,
} from './linearConfig.js';

function equal(actual: unknown, expected: unknown, what: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function ok(value: unknown, what: string) {
  if (!value) throw new Error(what);
}

const REVIEW_LABEL_ID = '58b02ab3-7f11-4f8e-994d-bb3e94503ecc';
const ROW_ID = '5b1d6f0e-6a55-4b61-9d0c-0c8e3a1f7a11';
const row = {
  id: ROW_ID,
  type: 'bug',
  message: 'The calendar shows last week.\nIt was fine yesterday.',
  user_id: '9d2f7f52-0c6a-4a39-8a51-3f3f0c7f5b22',
  user_email: 'fan@example.com',
  platform: 'web', device_class: 'desktop', os: 'macOS', browser: 'Chrome', screen: '/calendar',
};

type Call = { query: string, variables: Record<string, unknown>, authorization: string | null };
/** A stand-in for fetch that answers each call from a list and records what was sent. */
function fakeLinear(answers: unknown[]) {
  const calls: Call[] = [];
  const impl = ((_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ query: body.query, variables: body.variables, authorization: new Headers(init.headers).get('authorization') });
    return Promise.resolve(Response.json(answers[calls.length - 1] ?? { errors: [{ message: 'unexpected call' }] }));
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const none = { data: { issues: { nodes: [] } } };
const created = { data: { issueCreate: { success: true, issue: { id: ROW_ID, identifier: 'SUH-9', url: 'https://linear.app/savblack/issue/SUH-9/x' } } } };

Deno.test('feedback becomes a readable issue: title, what they wrote, kind, device, record id', () => {
  const issue = feedbackIssue({ row });
  equal(issue.title, 'Feedback: The calendar shows last week. It was fine yesterday.', 'title');
  equal(feedbackIssue({ row: { ...row, message: 'x'.repeat(200) } }).title, `Feedback: ${'x'.repeat(67)}...`, 'title cut at 70');
  ok(issue.description.startsWith('> The calendar shows last week.\n> It was fine yesterday.'), 'the message, quoted');
  ok(issue.description.includes('- Kind: Bug report'), 'kind');
  ok(issue.description.includes('- Sent from: Website on desktop, Chrome on macOS, /calendar'), 'device line');
  ok(issue.description.includes(`- Feedback record: ${ROW_ID}`), 'record id');
  equal(issue.recordId, ROW_ID, 'the row id is the issue id');
});

Deno.test('the issue never carries the email address or anything that names the person', () => {
  for (const issue of [feedbackIssue({ row }), feedbackIssue({ row: { ...row, username: 'filmfan' } })]) {
    const all = `${issue.title}\n${issue.description}`;
    ok(!all.includes('fan@example.com'), 'no email');
    ok(!all.includes('filmfan'), 'no username');
    ok(!all.includes(row.user_id), 'no account id');
    ok(all.includes('- From: Signed-in Plot user'), 'signed in or not is all it says');
  }
  ok(feedbackIssue({ row: { ...row, user_id: null, user_email: null } }).description.includes('- From: Anonymous visitor'), 'anonymous');
});

Deno.test('labels: the kind and the source, never Review', () => {
  equal(feedbackIssue({ row }).labelIds, [LINEAR_KIND_LABEL_IDS.bug, LINEAR_SOURCE_LABEL_ID], 'bug report');
  equal(feedbackIssue({ row: { ...row, type: 'feature' } }).labelIds, [LINEAR_KIND_LABEL_IDS.feature, LINEAR_SOURCE_LABEL_ID], 'feature request');
  equal(feedbackIssue({ row: { ...row, type: 'general' } }).labelIds, [LINEAR_KIND_LABEL_IDS.general, LINEAR_SOURCE_LABEL_ID], 'general is Improvement');
  equal(feedbackIssue({ row: { ...row, type: 'constructor' } }).labelIds, [LINEAR_KIND_LABEL_IDS.general, LINEAR_SOURCE_LABEL_ID], 'an unknown kind is general');
  for (const type of ['bug', 'feature', 'general']) ok(!feedbackIssue({ row: { ...row, type } }).labelIds.includes(REVIEW_LABEL_ID), 'no Review label');
  ok(!reportIssue({ row: { id: ROW_ID, reported_id: 'a', reporter_id: 'b' }, reason: 'Spam', surface: 'Public profile' }).labelIds.includes(REVIEW_LABEL_ID), 'no Review label on a report');
});

Deno.test('screenshots are linked when links exist, counted when they do not', () => {
  ok(feedbackIssue({ row, screenshots: 2, screenshotLinks: ['https://x.example/1', 'https://x.example/2'] })
    .description.includes('- Screenshots: [Screenshot 1](https://x.example/1), [Screenshot 2](https://x.example/2)'), 'linked');
  ok(feedbackIssue({ row, screenshots: 2 }).description.includes('- Screenshots: 2 screenshots saved with the feedback'), 'counted');
  ok(!feedbackIssue({ row }).description.includes('Screenshots'), 'none');
});

Deno.test('a report issue carries the reason, the surface and both account ids', () => {
  const issue = reportIssue({
    row: { id: ROW_ID, reported_id: 'reported-1', reporter_id: null, detail: 'They keep\nmessaging me', platform: 'ios', app_version: '1.10.0' },
    reason: 'Harassment or bullying', surface: 'Public profile',
  });
  equal(issue.title, 'Report: Harassment or bullying (Public profile)', 'title');
  ok(issue.description.startsWith('> They keep\n> messaging me'), 'detail quoted');
  ok(issue.description.includes('- Reported user: reported-1'), 'reported id');
  ok(issue.description.includes('- Reported by: Reporter account deleted'), 'deleted reporter');
  ok(issue.description.includes('- Sent from: iPhone app 1.10.0'), 'device line');
  equal(issue.labelIds, [LINEAR_SOURCE_LABEL_ID], 'source label only');
});

Deno.test('filing sends the key as is, and creates the issue in Triage in the Plot project', async () => {
  const { impl, calls } = fakeLinear([none, created]);
  const issue = await fileIntakeIssue('lin_api_test', feedbackIssue({ row }), impl);
  equal(issue, { id: ROW_ID, identifier: 'SUH-9', url: 'https://linear.app/savblack/issue/SUH-9/x' }, 'the issue');
  equal(calls.length, 2, 'look up, then create');
  equal(calls[0].authorization, 'lin_api_test', 'no Bearer prefix');
  equal(calls[0].variables, { id: ROW_ID }, 'looked up by the row id');
  const input = calls[1].variables.input as Record<string, unknown>;
  equal(input.id, ROW_ID, 'the row id is the issue id');
  equal(input.teamId, LINEAR_TEAM_ID, 'team');
  equal(input.projectId, LINEAR_PROJECT_ID, 'project');
  equal(input.stateId, LINEAR_TRIAGE_STATE_ID, 'Triage');
  equal(input.labelIds, [LINEAR_KIND_LABEL_IDS.bug, LINEAR_SOURCE_LABEL_ID], 'labels');
});

Deno.test('a retry finds the issue already filed and does not create a second one', async () => {
  const { impl, calls } = fakeLinear([{ data: { issues: { nodes: [{ id: ROW_ID, identifier: 'SUH-9', url: 'https://linear.app/x' }] } } }]);
  const issue = await fileIntakeIssue('k', feedbackIssue({ row }), impl);
  equal(issue.url, 'https://linear.app/x', 'the existing issue');
  equal(calls.length, 1, 'no create call');
});

Deno.test('with Triage switched off the issue is filed in the default state instead', async () => {
  const refused = { errors: [{ message: 'Entity not found in validateAccess: stateId', extensions: { code: 'INPUT_ERROR' } }], data: null };
  const { impl, calls } = fakeLinear([none, refused, created]);
  const issue = await fileIntakeIssue('k', feedbackIssue({ row }), impl);
  equal(issue.identifier, 'SUH-9', 'filed');
  equal('stateId' in (calls[2].variables.input as Record<string, unknown>), false, 'second try has no state');
});

Deno.test('a failure throws without quoting Linear, whose errors can repeat what the person wrote', async () => {
  const echo = { errors: [{ message: `Argument Validation Error: ${row.message} fan@example.com`, extensions: { code: 'INVALID_INPUT' } }], data: null };
  for (const answers of [[none, echo], [echo]]) {
    const { impl, calls } = fakeLinear(answers);
    let thrown: Error | null = null;
    try { await fileIntakeIssue('k', feedbackIssue({ row }), impl); } catch (error) { thrown = error as Error; }
    ok(thrown, 'throws');
    ok(!thrown!.message.includes('calendar') && !thrown!.message.includes('fan@example.com'), 'no submitted text in the error');
    equal(calls.length, answers.length, 'no retry for a failure that is not about the state');
  }
  const { impl } = fakeLinear([]);
  let auth: Error | null = null;
  try {
    await linearRequest('bad', 'query { viewer { id } }', {}, (() => Promise.resolve(new Response('{"errors":[{"message":"Authentication required","extensions":{"code":"AUTHENTICATION_ERROR"}}]}', { status: 401 }))) as unknown as typeof fetch);
  } catch (error) { auth = error as Error; }
  ok(auth?.message === 'Linear answered 401 (AUTHENTICATION_ERROR)', 'a revoked key is a named failure');
  void impl;
});

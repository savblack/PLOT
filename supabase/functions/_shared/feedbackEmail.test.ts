import { FEEDBACK_PREFIX, feedbackEmail, feedbackSnippet } from './feedbackEmail.js';

function equal(actual: unknown, expected: unknown, what: string) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function ok(value: unknown, what: string) {
  if (!value) throw new Error(what);
}

const full = {
  kind: 'Bug report',
  message: 'The calendar shows last week.\nIt was fine yesterday.',
  signedIn: true,
  username: 'filmfan',
  email: 'fan@example.com',
  sentFrom: 'Website on desktop, Chrome on macOS, /calendar',
  issueUrl: 'https://linear.app/savblack/issue/SUH-1/feedback',
  feedbackId: 'f-1',
};

Deno.test('the subject is "Plot Feedback: " and the start of what they wrote, on one line', () => {
  equal(FEEDBACK_PREFIX, 'Plot Feedback: ', 'prefix');
  equal(feedbackEmail(full).subject, 'Plot Feedback: The calendar shows last week. It was fine yesterday.', 'short message');
  const long = feedbackEmail({ ...full, message: 'x'.repeat(200) }).subject;
  equal(long, `Plot Feedback: ${'x'.repeat(57)}...`, 'long message is cut');
  equal(feedbackSnippet('  '), '(no message)', 'empty message');
  ok(!feedbackEmail({ ...full, message: 'hello\r\nBcc: someone@example.com' }).subject.includes('\n'), 'no line break reaches the subject');
});

Deno.test('the body says what they wrote, who, and links the Linear issue', () => {
  const { text, html } = feedbackEmail(full);
  ok(text.includes('The calendar shows last week.\nIt was fine yesterday.'), 'the whole message, line breaks kept');
  ok(text.includes('Kind: Bug report'), 'kind');
  ok(text.includes('Who: filmfan (fan@example.com)'), 'username and email');
  ok(text.includes('Open in Linear: https://linear.app/savblack/issue/SUH-1/feedback'), 'Linear link in text');
  ok(html.includes('<a href="https://linear.app/savblack/issue/SUH-1/feedback">Open in Linear</a>'), 'Linear link in html');
  ok(text.includes('Feedback record: f-1'), 'record id');
});

Deno.test('where it was sent from is the first line, before what they wrote', () => {
  const { text, html } = feedbackEmail(full);
  ok(text.startsWith('Sent from: Website on desktop, Chrome on macOS, /calendar\n'), 'first line of the text');
  ok(html.startsWith('<p><strong>Sent from:</strong> Website on desktop, Chrome on macOS, /calendar</p>'), 'first line of the html');
  const phone = feedbackEmail({ ...full, sentFrom: 'iPhone app 1.10.0, iOS 18.2, Settings screen' }).text;
  ok(phone.startsWith('Sent from: iPhone app 1.10.0, iOS 18.2, Settings screen\n'), 'iPhone');
});

Deno.test('feedback saved before the device was recorded says so instead of guessing', () => {
  const { text } = feedbackEmail({ ...full, sentFrom: null });
  ok(text.startsWith('Sent from: Not recorded.'), 'says it is not recorded');
});

Deno.test('a visitor who is not signed in is described as such', () => {
  const { text } = feedbackEmail({ ...full, signedIn: false, username: null, email: null });
  ok(text.includes('Who: Someone who was not signed in.'), 'anonymous');
});

Deno.test('a failed Linear filing is said plainly and no link is offered', () => {
  const { text, html } = feedbackEmail({ ...full, issueUrl: null, linearFailed: true });
  ok(text.includes('could not be added to Linear'), 'says it failed');
  ok(!html.includes('<a '), 'no link');
  ok(!feedbackEmail({ ...full, issueUrl: 'javascript:alert(1)' }).html.includes('<a '), 'only https links');
});

Deno.test('test feedback on Staging says no issue was made, and does not call it a failure', () => {
  const { text, html } = feedbackEmail({ ...full, issueUrl: null, linearSkipped: true });
  ok(text.includes('test copy of Plot'), 'says why');
  ok(!text.includes('could not be added'), 'not described as a failure');
  ok(!html.includes('<a '), 'no link');
});

Deno.test('screenshots are counted, and said to be on the issue only when there is one', () => {
  ok(feedbackEmail({ ...full, attachments: 2 }).text.includes('Screenshots: 2 attached. They are linked on the Linear issue.'), 'with an issue');
  ok(feedbackEmail({ ...full, attachments: 1, issueUrl: null }).text.includes('Screenshots: 1 attached. They are saved with the feedback.'), 'without one');
});

Deno.test('the email never mentions Notion', () => {
  for (const parts of [full, { ...full, issueUrl: null }, { ...full, issueUrl: null, linearSkipped: true }, { ...full, linearFailed: true, attachments: 3 }]) {
    const { html, text, subject } = feedbackEmail(parts);
    ok(!/notion/i.test(html + text + subject), 'no Notion wording or link');
  }
});

Deno.test('what a person typed cannot add markup, and the copy has no em dashes', () => {
  const { html, text, subject } = feedbackEmail({ ...full, message: '<img src=x onerror=1>', username: '<b>x</b>', sentFrom: '<i>x</i>' });
  ok(!html.includes('<img') && !html.includes('<b>x') && !html.includes('<i>x'), 'escaped');
  for (const s of [html, text, subject, feedbackEmail({ ...full, issueUrl: null }).text, feedbackEmail({ ...full, sentFrom: null, linearSkipped: true }).text]) ok(!s.includes('\u2014'), 'no em dash');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMAILS, emailByKey, renderEmail } from '../emails/copy.mjs';
import { STEPS } from '../src/steps.js';

/** What a reader sees: tags and entities removed. */
const textOf = (html) => html
  .replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, ' ')
  .replace(/<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&middot;', ' ')
  // Last, so "&amp;quot;" cannot turn into a quote.
  .replaceAll('&amp;', '&')
  .replace(/\s+/g, ' ');

test('there are seven emails: one per step, plus the Premium welcome', () => {
  assert.deepEqual(EMAILS.map((email) => email.key), ['welcome', 'day2', 'day7', 'day11', 'day15', 'premium', 'day30']);
  for (const step of STEPS) assert.ok(emailByKey(step.key), `no email for step ${step.key}`);
  assert.equal(new Set(EMAILS.map((email) => email.name)).size, 7);
  for (const email of EMAILS) assert.match(email.name, /^Plot lifecycle 2026-12 - \d /);
});

test('every email keeps the shell: unsubscribe link, footer, preview line, mobile rules', () => {
  for (const email of EMAILS) {
    const html = renderEmail(email);
    // The Premium welcome (the subscription confirmation) keeps Brevo's own
    // tag; every other email carries the signed link the senders pass in.
    const link = email.key === 'premium' ? '{{ unsubscribe }}' : '{{ params.UNSUBSCRIBE_URL }}';
    assert.ok(html.includes(`<a href="${link}"`), `${email.key}: no unsubscribe link`);
    assert.ok(html.includes('Plot is a product of Susumu House.') && !html.includes('SUSUMU'), `${email.key}: no footer`);
    assert.ok(html.includes('https://app.theplot.tv/logo-email.png'), `${email.key}: no header image`);
    assert.ok(html.includes('@media (max-width:620px)'), `${email.key}: no mobile rules`);
    assert.ok(html.includes('icon-instagram.png') && html.includes('icon-threads.png') && html.includes('icon-x.png'));
    assert.ok(html.includes('<span style="display:none;max-height:0;overflow:hidden;opacity:0;">'), `${email.key}: no preview line`);
    assert.ok(email.subject && email.preview && email.subject.length <= 60 && email.preview.length <= 110);
  }
});

test('copy rules a machine can check', () => {
  for (const email of EMAILS) {
    const text = `${email.subject} ${email.preview} ${textOf(email.body)}`;
    assert.ok(!/[\u2013\u2014]/.test(text), `${email.key}: em or en dash`);
    assert.ok(!/savannah/i.test(text), `${email.key}: names the owner`);
    assert.ok(!/\b(media |free |one )?types?\b/i.test(text.replace(/\btyped\b/gi, '')), `${email.key}: calls media "types"`);
    assert.ok(!/\bjournal\b/i.test(text), `${email.key}: journal framing`);
    assert.ok(!/free trial|7[- ]day|\bDecide\b/i.test(text), `${email.key}: sells something Plot no longer has`);
    assert.ok(!/\b(colour|favourite|organise|theatre|programme)\b/i.test(text), `${email.key}: British spelling`);
    assert.ok(!/\bplot\b/.test(text.replace(/theplot\.tv/g, '')), `${email.key}: lowercase brand in prose`);
    // Any price is one of the two real ones.
    for (const price of text.match(/\$\d+(\.\d+)?/g) ?? []) assert.ok(['$3', '$24'].includes(price), `${email.key}: ${price}`);
  }
});

test('nothing reads the Brevo attributes that are no longer kept up to date', () => {
  for (const email of EMAILS) {
    const html = renderEmail(email);
    const tags = html.match(/\{[{%][\s\S]*?[}%]\}/g) ?? [];
    for (const tag of tags) {
      assert.ok(["{{ contact.FIRSTNAME | default : 'there' }}", '{{ unsubscribe }}', '{{ params.UNSUBSCRIBE_URL }}'].includes(tag), `${email.key}: ${tag}`);
    }
  }
});

test('the two emails about the free plan say the same things as the pricing page', () => {
  for (const key of ['day11', 'day15']) {
    const text = textOf(emailByKey(key).body);
    assert.match(text, /\$3 a month or \$24 a year/);
    assert.match(text, /movies and TV, books and audiobooks, games, or anime and manga/);
    assert.match(text, /read-only/);
    assert.match(text, /once every 30 days/);
    assert.match(text, /app\.theplot\.tv/);
    // One button.
    assert.equal(emailByKey(key).body.match(/<!--\[if !mso\]>/g).length, 1);
  }
  assert.match(textOf(emailByKey('day11').body), /Nothing is deleted/);
  assert.match(textOf(emailByKey('day15').body), /Nothing was deleted/);
});

test('the welcome and Premium emails name anime and manga with the other media', () => {
  assert.match(textOf(emailByKey('welcome').body), /movies and TV, anime and manga, books and audiobooks, and games/);
  assert.match(textOf(emailByKey('premium').body), /movies and TV, anime and manga, books and audiobooks, and games/);
});

test('the Premium welcome repeats the pricing page on cancelling and refunds', () => {
  const pricing = readFileSync(new URL('../../../../website/pricing.html', import.meta.url), 'utf8').replaceAll('’', "'");
  const text = textOf(emailByKey('premium').body);
  for (const promise of [
    "keep Premium until the end of the period you've paid for",
    "iPhone purchases follow Apple's refund rules",
    'Your rights under consumer law are not affected',
    'Manage subscription in Settings',
  ]) {
    assert.ok(pricing.includes(promise), `the pricing page no longer says: ${promise}`);
    assert.ok(text.includes(promise), `the Premium welcome does not say: ${promise}`);
  }
  assert.match(text, /Not happy\? Email support@theplot\.tv within 30 days of a payment for a full refund\./);
});

test('every link goes to Plot and says which email it came from', () => {
  for (const email of EMAILS) {
    const hrefs = [...email.body.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
    assert.ok(hrefs.length > 0);
    for (const href of hrefs) {
      if (href === 'mailto:support@theplot.tv') continue;
      const url = new URL(href);
      assert.equal(url.origin, 'https://app.theplot.tv', `${email.key}: ${href}`);
      assert.equal(url.searchParams.get('utm_campaign'), email.tag);
    }
  }
});

test('the footer says what the Unsubscribe link turns off, and where else to turn it off', () => {
  for (const email of EMAILS.filter((e) => e.key !== 'premium')) {
    const html = renderEmail(email);
    assert.ok(html.includes('Don&#39;t want tips and updates?'), `${email.key}: footer does not name tips and updates`);
    assert.ok(html.includes('turn them off in Settings anytime'), `${email.key}: footer does not mention Settings`);
    assert.ok(!html.includes('{{ unsubscribe }}'), `${email.key}: still uses Brevo's own unsubscribe tag`);
  }
});

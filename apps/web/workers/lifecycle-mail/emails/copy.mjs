// The words of the seven lifecycle emails. This file is the source: change the
// wording here, then run scripts/push-templates.mjs to update Brevo.
//
// Copy rules (test/emails.test.mjs holds the ones a machine can check):
//   - American English, sentence case, no em or en dashes.
//   - "Plot" in prose. Never the owner's name: say "we" or "Plot".
//   - Never call media "types". Name them: movies and TV, anime, books and
//     audiobooks, games.
//   - Premium is $3 a month or $24 a year, bought on the web. No card trial.
//   - What the free plan keeps and the refund wording must match the pricing
//     page FAQ (apps/website/pricing.html). Change them together.
//   - Nothing here may depend on what a person has saved or when they were
//     last seen. Those Brevo attributes (TITLE_1_NAME, TRACK_COUNT,
//     LAST_SEEN_AT) are no longer kept up to date.

import { shell } from './shell.mjs';

const SANS = "'DM Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const DISPLAY = "'Gabarito', 'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const APP = 'https://app.theplot.tv';

/** Text to HTML, with the same entities the live templates use. */
export const esc = (text) => String(text)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const greeting = `<p class="h" style="margin:0 0 20px;font-family:${DISPLAY};font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.03em;color:#292924;">Hi {{ contact.FIRSTNAME | default : 'there' }},</p>`;

/** One paragraph. `html` is trusted markup built from esc() and link(). */
const p = (html, bottom = 20) => `<p style="margin:0 0 ${bottom}px;font-family:${SANS};font-size:16px;line-height:26px;color:#292924;">${html}</p>`;

const list = (items) => `<ul style="margin:0 0 24px;padding:0 0 0 20px;font-family:${SANS};font-size:16px;line-height:26px;color:#292924;">${items
  .map((item, i) => `<li style="margin:${i === items.length - 1 ? '0' : '0 0 10px'};">${item}</li>`)
  .join('')}</ul>`;

const strong = (text) => `<strong style="font-weight:600;">${esc(text)}</strong>`;

/** A tracked app link. Every link carries the same campaign so PostHog can tell the emails apart. */
function url(path, campaign, content) {
  const joiner = path.includes('?') ? '&' : '?';
  return `${APP}${path}${joiner}utm_source=email&utm_medium=email&utm_campaign=${campaign}&utm_content=${content}`;
}

const link = (href, label) => `<a href="${esc(href)}" style="color:#FF88C8!important;font-weight:600;text-decoration:underline;">${esc(label)}</a>`;

/** The one pink button. Outlook gets the VML version, everything else the link. */
function button(href, label) {
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:4px auto 32px;"><tr><td align="center" bgcolor="#FF88C8" style="border-radius:9999px;background:#FF88C8;">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:44px;v-text-anchor:middle;width:230px;" arcsize="50%" stroke="f" fillcolor="#FF88C8"><center style="color:#292924;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${esc(label)}</center></v:roundrect><![endif]--><!--[if !mso]><!-- --><a href="${href}" style="display:inline-block;padding:12px 24px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:600;color:#292924;text-decoration:none;border-radius:9999px;background:#FF88C8;mso-hide:all;">${esc(label)}</a><!--<![endif]--></td></tr></table>`;
}

const signOff = (line) => p(`${esc(line)}<br>Plot`);

/**
 * @typedef {object} LifecycleEmail
 * @property {string} key       Step key. Matches src/steps.js and the LIFECYCLE_SENT attribute.
 * @property {string} name      The template's name in Brevo. The push script finds it by this.
 * @property {string} tag       Brevo tag, for its own reporting.
 * @property {string} subject
 * @property {string} preview   The hidden line an inbox shows after the subject.
 * @property {string} body      HTML between the header and the footer.
 */

/** @type {LifecycleEmail[]} */
export const EMAILS = [
  {
    key: 'welcome',
    name: 'Plot lifecycle 2026-12 - 1 Welcome (day 0)',
    tag: 'lifecycle_welcome',
    subject: 'Welcome to Plot',
    preview: 'Everything you watch, read and play, finally in one place.',
    body: [
      greeting,
      p(esc("Welcome to Plot. Everything you watch, read and play, and everything you've sworn you'll get around to, finally in one place: movies and TV, anime, books and audiobooks, and games.")),
      p(esc("For your first 14 days, everything is switched on. No card, no catch. Track all of it, build lists, and tell Search what you're in the mood for in plain words (\"something short and funny for a school night\" works).")),
      p(esc('The fastest way to start is with the last thing you finished. Search for it, mark it done, and give it the rating it deserves. One title in and Plot starts to feel like yours.')),
      button(url('/search', 'lifecycle_welcome', 'cta_button'), 'Add your first title'),
      p(`${esc('Prefer instant gratification?')} ${link(url('/import', 'lifecycle_welcome', 'imports'), 'Import your history.')} ${esc("Already tracking on Letterboxd, Trakt, Netflix or TMDB (or a few others)? Bring it over in a couple of clicks so you don't have to start from scratch.")}`),
      p(esc('Spot a bug, have a hot take, or want a certain feature? Just reply to this email. We read every single one.')),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'day2',
    name: 'Plot lifecycle 2026-12 - 2 Where are you up to (day 2)',
    tag: 'lifecycle_day2',
    subject: 'Where are you up to?',
    preview: 'Because "I think it was episode 4?" is a dangerous game.',
    body: [
      greeting,
      p(esc('Quick question: where are you up to? Halfway through a season, 200 pages into a book, or 40 hours into a game you swore would be a quick one?')),
      p(esc("Mark it in Plot now, so you don't come back next week playing episode roulette (or rereading a chapter you have definitely already read). Tick off the last episode you watched, set how far through the book you are, or log your hours in the game, and Plot holds your spot from here.")),
      p(esc("Haven't added anything yet? Start with whatever you're in the middle of right now. It takes about ten seconds.")),
      button(url('/home', 'lifecycle_day2', 'cta_button'), "Mark where I'm up to"),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'day7',
    name: 'Plot lifecycle 2026-12 - 3 Make it yours (day 7)',
    tag: 'lifecycle_day7',
    subject: 'Make a list only you could make',
    preview: 'From "90s thrillers" to "books I tell people I\'ve read."',
    body: [
      greeting,
      p(esc("You've had Plot for a week now, which means your taste is officially on the record. Next up: lists.")),
      p(esc('Sure, you can organize by director, decade, or genre like a civilized person. Or you can get wonderfully specific: "comfort watches for a mild existential crisis," "90-minute movies because I have work tomorrow," or "games where the dog is definitely fine." Keep them private or share them to prove to your friends that you have elite taste.')),
      button(url('/my-lists', 'lifecycle_day7', 'cta_button'), 'Start a list'),
      p(esc('A few more things worth trying while everything is switched on:'), 12),
      list([
        `${link(url('/smart-lists', 'lifecycle_day7', 'smart_lists'), 'Smart lists.')} ${esc('Set a few rules once and the list fills itself, and keeps itself up to date.')}`,
        `${link(url('/settings?section=connections', 'lifecycle_day7', 'calendar'), 'Release dates in your calendar app.')} ${esc('Premieres and new episodes, right next to your dentist appointment.')}`,
        `${link(url('/settings/themes', 'lifecycle_day7', 'themes'), 'Themes and app icons.')} ${esc('Dress Plot up however you like.')}`,
      ]),
      p(esc("Wish Plot did something it doesn't do yet? Just hit reply. Some of the best features start as a slightly unhinged idea, so don't hold back.")),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'day11',
    name: 'Plot lifecycle 2026-12 - 4 Three days left (day 11)',
    tag: 'lifecycle_day11',
    subject: 'Three days left of everything',
    preview: 'What stays free, what becomes read-only, and what it costs to keep it all.',
    body: [
      greeting,
      p(esc('A heads-up, not a sales pitch: your 14 days of everything end in about three days.')),
      p(esc("Here's exactly what happens then:"), 12),
      list([
        `${strong('You keep tracking one for free,')} ${esc("for as long as you like: movies and TV, books and audiobooks, or games. Your pick. If you don't choose, movies and TV carry on as they are, and you can change your pick once every 30 days.")}`,
        `${strong('The rest becomes read-only.')} ${esc("You can still see all of it. You just can't add to it.")}`,
        `${strong('Nothing is deleted.')} ${esc('Not a title, not a rating, not a list. Your stats and Insights stay free too.')}`,
      ]),
      p(esc("If you'd rather keep everything, Premium is $3 a month or $24 a year. That keeps all your media together, plus unlimited lists, release dates in your calendar app, and every theme and app icon. You buy it on the web at app.theplot.tv and can cancel anytime.")),
      button(url('/pricing', 'lifecycle_day11', 'cta_button'), 'See Premium'),
      p(esc('And if free is all you need, that is a perfectly good answer. Plot will still be here.')),
      p(esc('Questions? Just reply. A person reads these.')),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'day15',
    name: 'Plot lifecycle 2026-12 - 5 Your free plan starts today (day 15)',
    tag: 'lifecycle_day15',
    subject: 'Your free plan starts today',
    preview: 'Everything you saved is safe. Here is what you keep.',
    body: [
      greeting,
      p(esc("Your 14 days of everything are up, so your free plan starts today. Here's where things stand:"), 12),
      list([
        `${strong('You keep tracking one for free:')} ${esc("movies and TV, books and audiobooks, or games. If you haven't chosen yet, Plot will ask the next time you open it. No rush: until you pick, movies and TV carry on as they are. You can change your pick once every 30 days.")}`,
        `${strong('The rest is safe and read-only.')} ${esc("It's all still there to look at. Nothing was deleted, and nothing will be.")}`,
        `${strong('Stats and Insights are still free.')} ${esc('So are up to five lists.')}`,
      ]),
      p(esc('Want it all back? Premium is $3 a month or $24 a year, and it switches everything on again: all your media together, unlimited lists, release dates in your calendar app, and every theme and app icon. You buy it on the web at app.theplot.tv and can cancel anytime.')),
      button(url('/pricing', 'lifecycle_day15', 'cta_button'), 'See Premium'),
      p(esc('Either way, thanks for giving Plot a proper go. If something was missing, reply and tell us. A person reads these.')),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'premium',
    name: 'Plot lifecycle 2026-12 - 6 Premium welcome (on subscribe)',
    tag: 'lifecycle_premium_welcome',
    subject: "You're Premium. Thank you.",
    preview: 'What you have now, how to cancel, and how to reach a person.',
    body: [
      greeting,
      p(esc('Thank you. Really. Plot is a small, independent app, and Premium members are the reason it gets to keep going.')),
      p(esc("Here's what you have now:"), 12),
      list([
        esc('Everything together: movies and TV, anime, books and audiobooks, and games.'),
        esc('Make Plot yours: every theme in light and dark, your own app icon, and your lists pinned to the top of Home.'),
        esc('Unlimited lists, including smart lists.'),
        esc('Release dates in your calendar app.'),
      ]),
      button(url('/home', 'lifecycle_premium_welcome', 'cta_button'), 'Open Plot'),
      p(`${esc("The practical part. You can cancel anytime from Manage subscription in Settings, and you keep Premium until the end of the period you've paid for. We don't refund partial months or years. If you were charged by mistake, or something went wrong, email")} <a href="mailto:support@theplot.tv" style="color:#FF88C8!important;font-weight:600;text-decoration:underline;">support@theplot.tv</a> ${esc("within 14 days and we'll put it right. Payments are handled by Link, Stripe's checkout service, which may also refund a charge directly. Your rights under consumer law are not affected.")}`),
      p(esc('For anything else, just reply to this email. A person will read it.')),
      signOff('Happy tracking,'),
    ].join(''),
  },
  {
    key: 'day30',
    name: 'Plot lifecycle 2026-12 - 7 Check-in (day 30)',
    tag: 'lifecycle_day30',
    subject: "A month in. How's it going?",
    preview: "No guilt trip. This isn't a language-learning owl.",
    body: [
      greeting,
      p(esc("It's been about a month since you set up Plot, so this is us checking in. No guilt trip, we promise. This isn't a language-learning owl.")),
      p(esc("We'd just like to know how it's going. If something has been annoying, something broke, or Plot is missing the one thing you signed up for, hit reply and tell us straight. Honest feedback is the best way to figure out what we should fix or build next.")),
      p(esc("And if you've mostly been busy living your actual life away from a screen, we love that for you. Everything you saved is right where you left it."), 24),
      button(url('/home', 'lifecycle_day30', 'cta_button'), 'Open Plot'),
      signOff('Happy tracking,'),
    ].join(''),
  },
];

/** The full HTML Brevo stores for one email. */
export function renderEmail(email) {
  // The Premium welcome is the subscription confirmation, sent by
  // stripe-webhook. Its footer is left as it was (see emails/shell.mjs).
  return shell({ preview: esc(email.preview), body: email.body, notice: email.key === 'premium' ? 'legacy' : 'tips' });
}

/** @param {string} key */
export function emailByKey(key) {
  return EMAILS.find((email) => email.key === key) ?? null;
}

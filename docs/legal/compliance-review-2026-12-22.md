# Legal, privacy and accessibility review, 22 December 2026

This is a check of twenty areas before Plot starts charging people. It covers the
website (theplot.tv), the web app (app.theplot.tv) and the iPhone app.

It was done by an AI agent, not a lawyer. Where it says "a lawyer should read this",
that is a real recommendation and not a formality. Nothing here is legal advice.

Each area has three parts: where things stand, what was fixed in this pull request,
and what is still open. "Open" items are either for you (a decision) or for a lawyer.

## Status on 24 December 2026

Checked again against `main` after the review merged (#2098).

- **Seller:** settled. The ABN is on the legal pages (#2102).
- **Refunds:** still open. Ready drafts for each answer are linked from SUH-677.
- **iPhone analytics in Europe:** fixed in code (`apps/mobile/lib/analytics.ts`).
  It reaches people with the next iPhone build after 1.9.0. Do not submit an older
  build.
- **Share image:** replaced in #2106 with the picture you chose (the line over rows
  of covers). It still shows real posters, covers and game art, so the copyright
  point in area 18 still applies; it was your call to keep them.
- **Cloudflare Web Analytics:** still on for theplot.tv in the Cloudflare account
  (automatic install), checked through the Cloudflare API on 24 December.
- **Old TMDB key in the repository history:** it is the same key Plot uses today, so
  anyone who reads the history can use it. It has not been replaced.
- **JustWatch credit beside Where to watch:** added on the web and iPhone title pages
  (area 18).
- **Accessibility:** a second pass with a keyboard walk is in #2131.

## The four things to settle before taking money

1. **Who legally runs Plot.** The Terms say "Susumu House". The App Store seller is
   your personal name. A contract needs a real legal person on the other side, so
   these have to agree. See area 17. (Settled 22 December: Susumu House is a
   registered business and its ABN is now shown; the App Store seller stays your
   personal name for now, by choice.)
2. **The refund wording does not match how Stripe works.** Premium is sold through
   Stripe's "Managed Payments". Under it, Stripe (trading as Link) is the seller, and
   Link's support can refund a customer within 60 days without asking you. Plot's
   pages say charges are not refundable. See area 5.
3. **iPhone analytics in Europe.** The iPhone build that is in TestFlight counts
   people in the EU and UK without asking them. This pull request switches that off
   in the code, but it only takes effect in the next iPhone build. See areas 4 and 8.
4. **A share image with studio posters in it.** The picture shown when a Plot link is
   shared (`og-image.png`) has about twelve movie and TV posters baked into it. See
   area 18.

## 1. Privacy policy

**State.** The policy existed but left out a lot of what Plot really does: sign-in
with Google and Apple, Brevo (which receives every new account's email address),
books, games and anime sources, notifications, imports, and what stays behind after
an account is deleted. There were also two copies, one on the website and one inside
the web app, and they had drifted apart.

**Fixed.** The website policy now lists what is collected, every outside service
that was found in the code, where data is processed (Plot is run from Australia and
its providers are mostly in the United States), how long things are kept, and the
rights people have in Europe, the UK, California and Australia. The in-app copy was
rebuilt from the website text so the two say the same thing. Files:
`apps/website/privacy.html`, `apps/web/src/pages/PrivacyPage.jsx`.

**Open.**
- A lawyer should add the "legal basis" for each use of data, which European law
  expects a policy to state. Proposed wording: "We use your account, profile and
  activity data because we need it to provide Plot to you (performance of a
  contract). We use analytics only with your consent where the law requires it, and
  otherwise because we have a legitimate interest in understanding and improving
  the product. We send marketing email only with your consent."
- European and UK law can require a business outside Europe to name a
  representative inside the EU and inside the UK. Whether a service this small
  needs one is a lawyer's question.
- The age limit is 13. Several EU countries set 16 for consent to data use. Decide
  whether to keep 13 everywhere or raise it for Europe.
- The data export in Settings misses some tables (notifications, push tokens,
  blocks, saved comparisons, list invites, import jobs and a few others), and the
  account's email address itself. Worth a follow-up ticket.
- Deleting an account does not remove the person from PostHog, from the Linear
  and older Notion feedback records, or from Stripe. The policy now says so and gives an email
  address to ask. Automating it is a follow-up.
- Sign-up attempts on the newsletter are logged with a raw IP address and nothing
  deletes them. A follow-up should delete them after a set time.
- **Feedback now goes to Linear.** That change (#2091) merged while this review
  was under way, with its own privacy wording: feedback and reports carry basic
  device details, are filed in Linear without the email address or username, and
  older ones stay in Notion until deleted. This review keeps that wording in both
  copies of the policy. Open: delete the old Notion entries when you are ready,
  then drop the Notion line.
- Not checked: which region the Supabase database is in, and PostHog's own
  settings (whether it discards IP addresses, how long it keeps data).

## 2. Terms and conditions

**State.** The Terms cover Premium, automatic renewal, cancellation, the 14 days,
the free plan, acceptable use, liability and New South Wales law. Two things were
factually wrong: they said payments are taken "on Plot's behalf" (Stripe is the
seller), and the list of what the 14 days include left out anime and manga.

**Fixed.** The payment paragraph now says Premium is sold through Link, Stripe's
checkout service, and that the card statement shows LINK.COM. Cancellation now
mentions that it can also be done from the Link account. Anime and manga were added.
A sentence credits the book, anime, game and episode data sources and says Plot is
not affiliated with the brands it shows. Files: `apps/website/terms.html`,
`apps/web/src/pages/TermsPage.jsx`.

**Open.**
- The Terms are written very strongly in Plot's favor ("as is", "terminate for any
  reason", "non-refundable", the customer pays Plot's legal costs). Australia has
  penalties for unfair terms in standard consumer contracts, and Europe and the UK
  have similar rules. A lawyer should read sections 3, 7 to 11 and 13.
- The Terms do not say in so many words that the free plan can change. Section 12
  (we may change the Service) covers it in general. Proposed sentence for section 4:
  "What the free plan includes can change. If it does, we will tell you at least 30
  days before, and nothing you have saved will be removed."
- Section 13 says continued use means accepting new Terms. For a paid subscription,
  a notice by email before a material change is safer. Owner decision.
- The Terms now name all four free choices (movies and TV, books and audiobooks,
  games, or anime and manga), as you decided on 22 December. The pricing and About
  pages were updated to match in #2095.

## 3. Cookie policy

**State.** The privacy page had a cookies section but named no cookie and gave only
one lifetime.

**Fixed.** Section 7 now lists each cookie by name, who sets it, what it is for and
how long it lasts: `plot_dnt` (your analytics choice, one year), `plot_try_saved`
(24 hours), PostHog's identifier (one year), Google Analytics' `_ga` cookies (two
years, website only) and Cloudflare's bot-check cookies. It also says what is kept
in the browser's local storage, and that checkout happens on Stripe's own pages.

**Open.** The Cloudflare cookies could not be seen in a real page load because the
live site was showing its maintenance page during this review. They are described
from Cloudflare's own documentation. Check them once the site is back.

## 4. Cookie consent

**State.** Good. The website pages were loaded in a real browser, served as if they
were theplot.tv, with the device set to Berlin, Paris and London. Before an answer:
no request to PostHog or Google, no cookie, nothing in local storage. Decline: still
nothing, and one cookie remembering the no. Accept: analytics starts. Accept and
Decline are the same size and style. The choice can be changed from "Analytics
preferences" in the footer.

**Fixed.**
- Browsers can send a "Global Privacy Control" signal that means "do not sell or
  share my data". Plot now treats it as a no to analytics, everywhere, without
  showing the question. Someone who then turns analytics on from the privacy page
  keeps it on. This covers the website, the web app and the public list page.
- The iPhone app had no question and no switch, so people in Europe were counted
  without being asked. The app now sends nothing from a device in those regions.
  This needs a new iPhone build to take effect.

**Open.**
- The iPhone app still has no analytics switch for anyone. The wording for it is
  already written (`packages/core/copy/analyticsConsent.js`) but the screen is on
  hold. Building it is the proper fix.
- Cloudflare's own page counter (Web Analytics) loads on every page, before any
  answer. It sets no cookie and keeps nothing on the device, so the cookie rules
  probably do not need consent for it, but it is not stopped by Decline. The
  simplest option is to switch it off in the Cloudflare dashboard. It is now named
  in the privacy policy.

## 5. Refund policy

**State.** The pricing page, the Terms, the in-app plans page and the Premium
welcome email all say the same thing: charges are not refundable, email within 14
days if charged by mistake, and consumer-law rights still apply. That part is
consistent.

The problem is that it does not match Stripe. Checkout uses Stripe Managed
Payments (`supabase/functions/_shared/checkout.ts`). Stripe's documentation says
that under it Stripe is the merchant of record, customers can ask Link support for
a refund, Stripe "can issue refunds within 60 days of the original transaction in
certain cases", and eligible requests "are automatically approved without
contacting you" unless that setting is changed in the Stripe dashboard.

**Fixed.** Nothing in the refund wording. This is your decision.

**Open (needs you, then a lawyer's read).** Proposed wording, to use on the pricing
page, the Terms, the plans page and the welcome email:

> "You can cancel anytime and keep Premium until the end of the period you've paid
> for. We don't refund partial months or years. If you were charged by mistake, or
> something went wrong, email support@theplot.tv within 14 days and we'll put it
> right. Payments are handled by Link, Stripe's checkout service, which may also
> refund a charge directly. Your rights under consumer law are not affected, which
> includes the Australian Consumer Law and, in the EU and UK, the right to cancel a
> new subscription within 14 days."

Two more points for the lawyer:
- In the EU and UK a new online subscription can normally be cancelled within 14
  days for a refund, unless the customer agreed to start straight away and
  acknowledged losing that right. Because Stripe is the seller, Stripe's checkout
  terms handle this, not Plot's. Check what the live checkout page says.
- Also check the "automatic refund approval" setting in Stripe so it matches
  whatever you promise.

## 6. Form consent

**State.** Web sign-up shows "By continuing you agree to our Terms, Community
Standards and Privacy Policy" with links. Marketing email is off by default and is
switched on in Settings (no pre-ticked box anywhere). The newsletter and the iPhone
waitlist both send a confirmation link before adding anyone (double opt-in). Every
marketing and lifecycle template has an unsubscribe link.

**Fixed.**
- The iPhone sign-up screen showed no terms or privacy line at all. It now shows
  the same sentence as the web, with links.
- The newsletter and waitlist forms now say that a confirmation email is sent, that
  you can unsubscribe anytime, and link to the privacy policy.

**Open.**
- The lifecycle email series (currently switched off) is written to go to every
  new account, not only to people who turned marketing email on. In Europe that
  needs either consent or a clear chance to say no at sign-up. Before switching it
  on, either send it only to people with marketing email on, or add a line and an
  opt-out at sign-up. Owner decision; a lawyer can confirm which is enough.
  **Decided 24 Dec 2026:** everyone who signs up gets the series, with a clear
  way out. The Sign up and Sign in screens on web and iPhone (an account can
  be made from either, with Google, Apple or a magic link) now say "We'll email you tips to get
  started and occasional updates. Unsubscribe any time." with an unticked
  "Don't email me tips and updates" box. Settings has a "Tips and updates"
  switch, and every email in the series has a working Unsubscribe link plus a
  one-click List-Unsubscribe header. The welcome goes to everyone. The privacy
  policy says so. This is the "soft opt-in" route (refusal offered at sign-up and
  in every message); a lawyer can still confirm it is enough in each country.
- The older alert emails have an unsubscribe link in the body but no one-click
  "List-Unsubscribe" header. Gmail and Yahoo expect that header on bulk mail.

## 7. Only necessary data

**State.** Plot collects little: email, profile details you type, what you track,
and usage analytics. There is no date of birth, no precise location and no
advertising identifier. Analytics events carry the length of a typed search, not
its text, and no email addresses.

**Fixed.** Nothing in the data itself. The privacy policy now lists every field.

**Open.**
- Four profile columns are collected or reserved and never read by any code:
  `is_supporter`, `last_kofi_tip_at`, `watch_together_requests_from`,
  `watchlist_availability_alerts`. Drop them when convenient.
- One analytics event (`referral_completed`) sends the referrer's username. An id
  would do.
- Session recordings hide what is typed but not what is shown, so an email address
  displayed in Settings is recorded. Consider masking that row.
- Brevo still holds old contact attributes from the paused sync (`TRACK_COUNT`,
  `LAST_SEEN_AT`, `SAVED_TITLES`, `TITLE_n_*`), and the sign-up step still sends
  the names of saved titles. Nothing uses them while the series is off. Either
  clear them in Brevo or name them in the privacy policy before the series goes on.

## 8. Analytics tracking

**State.** PostHog runs only on the three production addresses, only after consent
in Europe, and identifies a signed-in person by their account id (no email). Google
Analytics runs on the website only, behind the same gate. Session recording runs in
the web app with typed input hidden.

**Fixed.**
- Session recording on the marketing website depended on a PostHog setting. The
  policy says recordings happen only in the web app, so the website now switches
  recording off in code.
- Global Privacy Control and the iPhone change, as in area 4.

**Open.**
- App Store privacy label. `docs/ops/app-store-listing.md` now has the corrected
  table. Declare, all linked to the person and none used for tracking: email
  address, name, photos (profile picture), user ID, other user content, product
  interaction, **search history** (typed searches, new), **device ID** (the
  notification token, new), and **crash and diagnostic data** (errors are sent to
  PostHog, previously marked No). No tracking prompt is needed: the app has no
  advertising identifier and shares nothing with advertisers or data brokers.
- Not checked: PostHog's project settings (IP addresses, retention).

## 9. Third-party embeds

**State.** Fonts are served from Plot's own site and apps. There are no social
widgets. Trailers on the website use YouTube's privacy-enhanced player. Posters
and covers load straight from TMDB and the other catalog sources.

**Fixed.** The privacy policy now says that artwork and trailers load directly
from those services, which therefore see the visitor's IP address.

**Open.**
- On What's On articles the YouTube player loads with the page, not on click, and
  is not behind the consent question. Loading it only on click (as the title pages
  do) would be cleaner for European visitors.
- The iPhone app plays trailers from youtube.com, not the privacy-enhanced address.
- Emails load DM Sans from Google Fonts when opened, which tells Google the email
  was opened. Small, but worth removing.
- The security policy still allows a few addresses nothing uses (YouTube frames in
  the web app, Cloudflare Insights in the list). Tidy when convenient.

## 10. Accessibility overall

**State.** An automated checker (axe-core, WCAG 2.2 AA) was run over 12 website
pages, 19 web app screens and all 348 Storybook stories, in light and dark.

**Fixed.** Website failures went from 75 to 14 (light) and 73 to 15 (dark). The
remaining ones are all on What's On, which is drawn by a server function and only
updates after this merges. Web app screens went from 87 to 63 in each theme.
Fixes: error messages are now announced to screen readers on sign-in, sign-up,
password reset, onboarding, import and settings; the footer list is marked up
correctly; a card on the homepage is no longer hidden from screen readers; a
progress bar has a name. On iPhone, 36 buttons gained a button role, 10 gained a
selected or checked state, three backdrops are now labeled "Close", and four fixed
heights became minimum heights so larger text is not cut off.

**Open.**
- About 20 card and row components have a spoken name that leaves out words shown
  on screen ("Open Dune" while the card also shows the year and kind). 63 on app
  screens. It is one rule, low harm, and too wide for this pass.
- iPhone was reviewed by reading code only. Nobody ran VoiceOver or large text on
  a device.
- No "skip to content" link, by your decision. Not flagged.

## 11. Alt text

**State.** Mostly right already. Posters carry the title, decorative images are
empty.

**Fixed.** Four poster-only links in the weekly digest email now have the title as
alt text. "More like this" posters on title pages no longer read each title twice.

**Open.** None found.

## 12. Color contrast

**State.** The main pairs pass comfortably: charcoal on cream is 13.1 to 1 (light)
and 17.0 to 1 (dark); the label on a pink button is 6.7 to 1. The failures were
small colored text on its own tint, and a few dark-mode buttons on What's On.

**Fixed (before, after; 4.5 to 1 is the pass mark for text).**
- Pink text on the pale pink chip, light: 4.47, now 5.54.
- Sage text on the sage chip, light: 4.22, now 5.14.
- Danger red on its tint (error boxes), light: 4.39, now 5.45.
- "Start tracking" and "Subscribe" on What's On, dark: 1.90, now 6.69.
- Trailer play icon on title pages, dark: 1.90, now 6.69.
- Faint grey labels on What's On, light: 3.33, now 5.18.
- Day labels on the homepage "Coming up" card, light: 3.52, now 5.48.
- "Free day" line on Home, dark: 4.44, now 5.84.

The brand pink itself was not changed.

**Open.**
- Pink hover text on the website is 3.29 to 1. The design guide says to keep the
  pink hover. Options: use the darker pink for the text, or keep the ink color and
  show pink only as an underline. Owner decision.
- Sign-in field borders are very faint (1.2 to 1) and are seen only because the
  field is white. A design call.
- The iPhone app uses the same colored-text-on-tint pairs. Not changed, not
  measured on a device.

## 13. Keyboard-friendly forms

**State.** A Tab walk over 10 website pages and 14 app screens found one stop with
no visible focus (the email field on What's On).

**Fixed.** That field now shows a focus ring. Errors are announced (area 10).

**Open.** Escape-to-close, focus returning to the button that opened a sheet, and
Enter-to-submit were not each driven by hand. Existing Storybook tests cover the
paywall and upgrade sheet. A manual pass with a keyboard is still worth an hour.

## 14. Clear button labels

**State.** No icon-only control without a name was found on the web. Wording says
what happens ("Go Premium", "Manage subscription").

**Fixed.** "Seen it" buttons are now spoken as "Seen it: Title", matching what is
shown. iPhone fixes as in area 10.

**Open.** On iPhone, the collapsed "Where to watch" header shows logos only. A few
older iPhone screens nest a button inside a button, which confuses VoiceOver.

## 15. Fake reviews

**State.** Clean. There are no testimonials, star ratings of Plot, user counts,
"loved by" lines, press logos or review markup anywhere on the site, in the apps,
in emails or in the App Store listing text. Title pages show the TMDB score and
label it as TMDB's.

**Fixed.** Nothing needed.

**Open.** The homepage mock-ups show made-up diary lines and "1,284 titles are on
your Plot". They read as examples, not as claims. Label them "Example" if you want
to be strict.

## 16. Unsupported claims

**State.** The sums are right: $24 a year against $36 is exactly four months free.
The list limit, search limits, themes and import sources match the code. No Android
claim anywhere.

**Fixed.**
- About page: the "Decide for $3 a month" line was reworded in #2095.
- About page: "trending on every service" now says "across the major streaming
  services".
- Homepage Premium tile: "Tell Plot how long you've got and what you're in the mood
  for" now says "Type what you feel like, the way you'd say it."
- App Store listing notes: "unlimited Decide picks" and "7-day trial" corrected.
- "We review reports within 24 hours" in the app now says "We aim to", matching
  the community page.
- The 11 streaming-service logo files and an iPhone picture that nothing used
  were removed from the website folder.

**Open.**
- **Old Decide picture.** The pricing page still shows three questions ("How much
  time? / Where do you watch? / In the mood for?", `apps/website/pricing.html`
  around line 486) and the homepage tile still shows Time, Service and Genre chips
  (`apps/website/index.html` around line 1415). Both need a redesign to show a
  typed search. Both also show "The Grand Budapest Hotel, Disney+", which is not
  true in every country.
- "Free forever" sits next to a rule that most of the library becomes read-only
  after 14 days. It is accurate for the one thing kept, but a strict reader could
  call it misleading. Owner decision.
- "Never miss a release" (About page) is ordinary sales talk. Left as is.
- The About page says other apps are "clunky" and names Letterboxd, Trakt and IMDb
  in a comparison that is not accurate for all three. Soften or remove the names.
- The About page and `llms.txt` still describe Plot as movies and TV only.
- `packages/core/copy/plansPage.js` still holds 7-day trial strings. They appear
  to be unused. Not confirmed.

## 17. Business details

**State.** The Terms, the privacy policy, the community page and every email give
"Susumu House, Level 1, 63-73 Ann Street, Surry Hills NSW 2010".

**Fixed.** "Australia" was added to the address everywhere it is used, including
the sign-in emails, the lifecycle emails, the alert and reminder emails and the
newsletter template.

**Settled (22 December 2026).** Susumu House is a registered Australian business,
ABN 72 692 380 092. The operator line in the Terms, the privacy policy and the
community page, on the website and in the web app, now reads "Susumu House (ABN 72
692 380 092)". The App Store seller is still your personal name. That is your choice
for now because it was easier; it can be moved to the business later, and
`docs/ops/app-store-listing.md` records it.

**Open (needs you).**
- The emails still give "Susumu House" and the address without the ABN. Adding it
  there is optional; it was left out of this change.
- Which addresses receive mail? The code uses support@, contact@, hello@,
  reports@, news@, feedback@ and billing@theplot.tv. Only reports@ is documented
  as having a mail rule. Send a test to each. There is no privacy@ address;
  contact@ is used for privacy requests.
- The website footer shows "© 2026 Plot" with no operator name. Adding "Operated
  by Susumu House, Sydney" is a one-line change once the name is settled.
- The lifecycle email templates live in Brevo. The address change reaches them
  only when the templates are pushed again, which needs your yes.

## 18. Image copyright

**State.** Fonts (DM Sans, Gabarito) carry their open licence. Icons are drawn
in-house. Posters, covers and streaming logos load from TMDB and the other
sources when the page is viewed, which their terms allow. The TMDB notice appears
word for word on the website, in Settings and in the newsletter.

**Fixed.**
- Credits on the About page and in Settings (web and iPhone) now include
  JustWatch and Open Library, which were missing, and the About page gained IGDB
  and AniList.
- Unused logo and device image files removed (area 16).

**Open.**
- **`og-image.png`** (website and web app) has about twelve studio posters baked
  in and the old "film & TV companion" line. Replace it with a wordmark-only image.
- `apps/web/public/ds/*.jpg` (18 files for the internal design page) are publicly
  reachable and some contain posters. Remove or move them.
- JustWatch is credited on title pages, the legal pages and now in Credits, but
  not right beside "Where to watch" in the web app or iPhone app. TMDB's terms ask
  for the credit where the data is shown. A small line there would settle it.
- Social cards bake TMDB posters into images posted to Instagram and elsewhere,
  with no credit on the card.
- Critic scores from Rotten Tomatoes arrive through OMDb. Whether OMDb's licence
  lets a paid product show them is unclear. A lawyer or OMDb should confirm.
- A New York Times top-100 list is reproduced in full
  (`packages/core/curatedListData/nyt-best-tv-21st-century.js`) with no permission
  on record.
- No source is recorded for `import-logos/trakt.png` or the three social icons
  used in emails.

## 19. Applicable local laws

| Law | Applies? | Does Plot meet it? |
| --- | --- | --- |
| GDPR and UK GDPR | Yes, Plot is offered to people in Europe and the UK | Partly. Consent, export and deletion are in place. Missing: legal basis in the policy, the EU and UK representative question, deletion at PostHog |
| ePrivacy (cookies) | Yes | Yes on the web. On iPhone only after the next build |
| CCPA / CPRA (California) | Probably not. It starts at about $26 million revenue, or data on 100,000 Californians, or mostly selling data. Plot is far below all three | Not required. Plot does not sell data and now honors Global Privacy Control anyway |
| CAN-SPAM (US) | Yes for marketing email | Yes: sender named, postal address, unsubscribe |
| Spam Act (Australia) | Yes | Yes for the newsletter. The lifecycle series relies on consent inferred from the account, with an opt-out at sign-up and an unsubscribe in every email (decided 24 Dec 2026, area 6) |
| Australian Consumer Law | Yes | The refund wording keeps consumer rights. The one-sided Terms need a lawyer (area 2) |
| US auto-renewal laws (California and others) | Yes for US buyers | Mostly. Price, renewal and how to cancel are shown before purchase and cancelling is online. The confirmation email with cancel steps is Plot's Premium welcome, which is part of the series that is switched off. Stripe sends a receipt. Turn the welcome email on before selling |
| FTC "click to cancel" | The federal rule was struck down in 2025, but the older law behind it still requires simple cancellation | Yes: cancel online from Settings or from Link |
| COPPA and age limits | Plot is not aimed at children and sets 13 | Yes for the US. See the 16 question for Europe (area 1) |
| EU Digital Services Act | Yes, lightly. Plot hosts public lists | Report and block exist, the community page explains moderation, a contact address is published. A non-EU service may need to name a legal representative in the EU: lawyer question |
| European Accessibility Act | Services from a business with fewer than 10 people and under 2 million euros turnover are exempt | Exempt for now. The fixes here were made anyway |
| App Store rules | Yes | Account deletion is in the app. The upgrade link shows only on the US store. The privacy label needs the three changes in area 8 |
| Affiliate disclosure (FTC, Amazon Associates) | Yes | Partly. Amazon's required sentence is in the Terms only. On 13 December you chose not to show a line beside the links "for now". The FTC expects the disclosure near the link. Recommended: one short line under "Where to watch" |

This table is a best reading, not legal advice.

## 20. Other legal risks

**State and open items.**
- **Trademarks.** Service and competitor names are used only to say what Plot works
  with. The Terms now say Plot is not affiliated with them.
- **Data sources.** Netflix Top 10 is downloaded from Netflix's public file, and a
  second chart comes from a paid API ("Movie of the Night"). No permission or
  licence terms are recorded for either. Confirm both allow use in a paid product.
- **AI-written content.** What's On articles and title summaries are drafted with
  an AI tool and signed "By Plot" or "From Plot". Readers are not told. No law
  clearly requires it for this kind of content today, but it is the honest thing
  to do. Suggested footer line: "Plot articles are drafted with AI tools and
  checked against sources." Owner decision.
- **User content.** Report and block exist in the app, and reports@theplot.tv is
  published. Public profiles and follows are switched off, which keeps this small.
- **Data breach.** There is no written plan for what to do if data leaks. Europe
  requires telling the regulator within 72 hours; Australia has its own scheme.
  Write a one-page plan: who decides, who is told, where the templates are.
- **Public repository.**
  - An old TMDB API key is in the history (added in commit `f4a938a07`, removed
    later). Rotate it if that has not been done.
  - Your personal email address is in 11 tracked files and your name is in the App
    Store notes. Making the repository private hides them from now on, but copies
    may already exist. Nothing else sensitive was found: other matches were public
    keys and test values.
  - History was searched for key patterns and email addresses across all commits.
    Phone numbers, street addresses, and the text of issues and pull requests were
    not searched.

## What was not checked

- The live site (it was showing a maintenance page), so real cookies in
  production were not observed. The consent test ran the real pages locally under
  the production address instead.
- PostHog, Stripe, Brevo and Cloudflare dashboard settings.
- The live Stripe checkout page wording.
- VoiceOver and large text on a real iPhone.
- The actual terms of TMDB, JustWatch, OMDb, Netflix and the New York Times were
  not re-read for this review.

---
status: active
owner: Savannah Black
last_reviewed: 2026-12-24
---

# Shared Design System

Plot uses one visual foundation across the app and the marketing site. The surfaces
do not need identical layouts, but they share the same brand mark, typography,
color roles, spacing rhythm, radii, motion language, and core control patterns.

**iPhone (Savannah, 22 Dec 2026):** the iPhone app shares the identity and the color
rules, not the controls. Its navigation and controls follow iOS convention, and the rules
below that describe a control's shape or position are web rules. See
[On iPhone](#on-iphone).

The system is **warm, flat and quiet.** The ground is cream, the ink is a soft charcoal,
and structure comes from two creams and hairline borders, not from depth or color.
The brand pink is spent in two deliberate ways; sage green is the quieter second voice;
shadow is a legibility rescue only.

## The rules on one screen

Read the rest of this file before changing a role or a rule. For everyday work, these
are the ones that get broken:

1. **Reach for the token, never the hex.** Premium themes swap every accent value.
2. **Pink has jobs that never mix.** `--accent` colors type and line; `--accent-fill`
   colors surfaces and only sits behind `--on-accent-fill` text; `--accent-secondary`
   (sage green) marks availability and positive state. A fill never colors type, an icon
   or a border.
3. **The accent is earned.** Only the uses listed under [Where the accent may go](#where-the-accent-may-go).
   Never decorative fills, large surfaces, generic branding or inactive content.
4. **Flat.** No drop shadow on cards, panels, buttons or modals. `--shadow-overlay` only
   when an element would otherwise be lost against what is behind it. Never a shadow on text.
5. **One pink chip per panel.** Sage chips repeat freely; they are labels, not signals.
6. **Buttons are compact pills sized to their label**, never full-width (one exception for
   sheets, below), in one of five variants ([Buttons](#buttons)): primary at most once
   per screen. iPhone uses the same five; its button height follows iOS.
7. **Charcoal says what, sage says which kind, pink says the one that matters.**

## The warm palette

Values are canonical in [`packages/core/tokens.js`](../../packages/core/tokens.js); this
table is the default family only.

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| `--bg` | `#F8F2EA` | `#0c0c0c` | Cream ground. Marketing and app share it. |
| `--surface` | `#FFFCF7` | `#191919` | Warm surface for inputs and raised rows. |
| `--surface-raised` | `#FFFFFF` | `#242424` | Reserved for the rare element that must lift. |
| `--surface-sunken` | `#F1E9DC` | `#111111` | The deeper cream: cards, panels, secondary buttons, chips. |
| `--text-primary` | `#292924` | `#f0efe8` | Charcoal ink. Never `#000`. |
| `--text-secondary` | `#5F5A52` | `#a8a69c` | Body copy on marketing, secondary labels in the app. |
| `--text-muted` | `#6B655D` | `#919085` | 4.78:1 on the deeper cream, so it still passes on cards. |
| `--accent` | `#E05578` | `#F06A88` | Pink for type and line: small text, icons, rings, ranks. |
| `--accent-text` | `#B83558` | `#F06A88` | The accent darkened for small text on any cream. |
| `--accent-fill` | `#FF88C8` | `#FF88C8` | The brand pink as a surface. 1.97:1 on cream: never type. |
| `--on-accent-fill` | `#292924` | `#292924` | The only text color on the fill. 6.69:1. |
| `--accent-secondary` | `#5F7030` | `#C9D48A` | Sage green, the second voice. 4.9:1 on cream. |
| `--accent-secondary-fill` | `#DBE1B0` | `#DBE1B0` | The sage tint the green sits on as a chip. |
| `--accent-secondary-tint` | `#D8E5CE` | `#223A2D` | A sage card ground (Home's 14-day note), `--text-primary` on it: 11.2:1 / 10.7:1. Dark is a cooler green, not the olive. |

Every text token clears 4.5:1 on `--bg` **and** on `--surface-sunken`, because cards are
the sunken cream and carry body text.

### The wordmark

The mark is the lowercase word **plot** in Gabarito 700, tracked `−0.045em`, with the
l's foot swept into the o (Oct 2026). No full stop, no symbol, no mascot, no capitals,
no o→t join: all were explored and declined in the Sept and Oct 2026 brand passes.

The font can't set the join, so the mark is vector outlines, not live text. The paths
live once in `packages/core/wordmark.js` (the favicon and footer SVGs carry the same
outlines). Render it through `PlotLogo` (web; `inherit` matches surrounding text),
`PlotWordmark` (mobile), or `wordmarkSvg()` (website, edge functions, generators);
never a raster. Email is the one exception: clients don't render SVG, so emails use
`https://app.theplot.tv/logo-email.png` (130×72, transparent, regenerate it from
`wordmarkSvg()` when the mark changes) with `alt="plot"` styled in the display face
for clients that block images.

## Canonical sources

Values have one source of truth; the rendered page is the visual contract; this file is
the prose for what code can't encode. If a value here disagrees with the code, the code
is right and this file needs fixing. A *rule* here that the code breaks is a code bug.

- **Token values:** [`packages/core/tokens.js`](../../packages/core/tokens.js): colors
  (light, dark and every Premium family), radii, spacing. Cross-platform, CI-enforced.
- **Web CSS variables:** [`apps/web/src/styles/tokens.css`](../../apps/web/src/styles/tokens.css).
  The color and radii block is **generated** from `tokens.js` (`pnpm run tokens:build`;
  `pnpm run tokens:check` fails the build on drift). Web-only tokens (typography, layout,
  motion, glass, shadow) are hand-authored in the same file, outside the generated block.
- **Mobile tokens:** [`apps/mobile/lib/tokens.ts`](../../apps/mobile/lib/tokens.ts), derived from `tokens.js`.
- **Marketing tokens:** [`marketing/templates/base.css`](../../marketing/templates/base.css),
  checked against `tokens.js` by `pnpm run tokens:marketing`. The website itself uses
  `apps/website/theme.css` and `apps/website/ui.css`.
- **Living reference page:** [`apps/web/src/pages/DesignSystemPage.jsx`](../../apps/web/src/pages/DesignSystemPage.jsx),
  served at **`http://localhost:5177/design-system`** in dev builds only.
- **Shared components:** [`PlotLogo.jsx`](../../apps/web/src/components/PlotLogo.jsx),
  [`PlotLoader.jsx`](../../packages/ui/PlotLoader.jsx).

## Spending pink and green

### Three jobs

The pink and the green are not interchangeable.

- **`--accent` (the pink as type and line)**: small text, icons, focus and selection
  rings, rank numbers, the active tab underline. A signal spent on the few things that
  earn it.
- **`--accent-fill` (the pink as surface)**: the primary button, chips, the Live badge,
  the sign-up pill. It only ever sits behind `--on-accent-fill` text and never colors
  type, an icon or a border.
- **`--accent-secondary` (sage green)**: availability and "now at home" chips on its sage
  fill, a positive state beside the pink. Spent even more sparingly. Never a primary action.

Neutral UI is **cream, charcoal and the warm grays.** Neither pink nor green is a
general-purpose palette color. The meaning-bearing tokens under [Color roles](#color-roles)
are the separate, permitted exception.

### Where the accent may go

- **Actions and controls:** Save, favorite, active tabs or indicators, and focus/hover
  states on interactive controls.
- **Not delete, remove or sign out.** Anything that takes something away is the danger
  red, not the accent: the confirm button in a "are you sure?" pop-up (`danger` on web's
  `ConfirmModal`, `destructive` / `variant="danger"` on mobile, the system destructive
  style in an iPhone alert) and the Sign out item's hover. Pink says "this is yours";
  red says "this cannot be taken back". This list said the accent until 13 Dec 2026,
  while the apps had always drawn these red.
- **Selection and progress:** selected filters and provider cards, onboarding/import/watch
  progress and completion, checked/current episodes, calendar today/selected days, and the
  EPG now line/active program.
- **Status and labels:** top-ranked list items, Premium/public-list/cinema/date-group labels,
  profile and settings status, and other explicit account/integration state.
- **Genre tags:** the accent's pale tint (`--accent-dim`) with charcoal text (`.tag--genre`
  on web, `tone="genre"` on mobile), so genres read apart from sage, which marks a state.
  Tint only: never pink type or the pink fill on a genre. (Savannah, 20 Nov 2026.)
- **Featured and chart hierarchy:** Discover hero badges and active actions, chart ranks,
  official labels, and equivalent featured-image hierarchy.
- **Star ratings:** every drawn star and its score (title panel, review composer, card
  ratings) takes `--rating`, which is the theme's `--accent-text` in every theme. Never
  amber, never the fill. Exception: a rating chip on artwork behind a scrim (History
  posters) stays white for legibility.

Do not use it for decorative fills, large surfaces, generic branding, or inactive content.

### Premium themes

Each Premium family (`themeFamilies` in `tokens.js`) comes in light and dark, picked by
the same Light / Dark / System control as the default. Each variant carries its own
accent, fill and secondary set, so Blush's accent is a teal and Ink's light fill is black.

- **Only the hue moves.** The approved uses above and the three jobs stay exactly as they are.
- **Always the token, never the pink's hex.** Several family fills are about 1.3:1 against
  their own ground, so a fill on type or a line fails outright.
- **Tokens that exist because one theme's fill can't do every fill job:**
  `--artwork-fill` / `--on-artwork-fill` for a chip or stamp over a poster (Ink's black
  fill would vanish on a dark image), `--on-accent-secondary-fill` for text on the sage
  chip, `--highlight` for a marker stroke behind body text.
- **The default family is exactly the base tokens.** Every variant is held to 4.5:1 for
  text on each ground and fill, and 3:1 for the accent on its ground, by
  `packages/core/tests/unit/themes.test.js`.

Outside the app, keep the established pink treatment: the marketing website, tabs,
badges, hover/navigation copy, newsletter/templates, OG images, transactional emails,
and server-rendered public list/profile pages. The exception is the share cards made
from the share sheet: they use the viewer's own theme family
([`share-cards.md`](share-cards.md), Themes) and keep the pink on the default family.

## Flat, with one legibility rescue

Separation and grouping come from the **surface tokens** (`--bg` / `--surface` /
`--surface-raised` / `--surface-sunken`) and **hairline borders** (`--border` /
`--border-strong`), never from lift. No drop shadows on cards, panels, buttons or modals.

- **`--shadow-overlay` is the one shadow.** Use it only when an element would otherwise be
  hard to make out against what sits behind it: a dropdown, panel, icon or floating
  control over arbitrary or image content, where a hairline can't do the job.
- **Image scrims** may use a gradient where the image needs a fade. That is readability,
  not decorative depth.
- **State rings are not elevation.** Focus and selected rings may use an outline or an
  inset `box-shadow` (for example `.interactive-surface:focus-visible` and
  `.cal-mini-day--today` in `app.css`). They must stay visible in both themes.
- **Never a shadow on text.** No soft `text-shadow` to lift glyphs off an image. Put a
  scrim or a solid chip behind the text instead.
- **The one sanctioned `text-shadow`** is the chart rank numeral (`.rank-cut`): its outline
  is a ring of flat copies in `--bg` painted behind the glyph, so the numeral reads as cut
  out of the poster. No blur, no offset. It exists because `-webkit-text-stroke` paints
  over the fill. A blurred or offset shadow on any text, this numeral included, is out.

### Text over imagery

- **Hero or backdrop copy:** a dark scrim (`--image-scrim`, usually a
  bottom-to-transparent gradient) for a readable lower third that doesn't hide the art.
- **Badges and compact labels:** a small solid dark chip behind the text, modest radius
  and padding, no `text-shadow`.
- **Chart ranks:** the big pink numeral (`--accent`, never `--accent-fill`) cut out of the
  poster's bottom-left corner (`.rank-cut`), sized at 39% of the poster's width, hanging
  off the poster's left edge and clipped by `.rank-cut-frame`. The same on the Discover
  platform charts, the My Lists Top 5 and the public profile Top 5. A rank never gets a chip.
- **Always:** check contrast over light and dark image areas in both themes, against real
  artwork, and never rely on color alone for state.

## The reference: the Trending panel

The landing page's "Everything. In one place." section uses every color correctly. New
work should match it rather than invent a new distribution:

- **Cream panel** (`--surface-sunken`, no border, no shadow) on the cream ground, rows
  separated by hairlines.
- **Charcoal for everything that carries information:** panel title, rank numbers,
  titles; the meta line in the warm gray. Rank numbers here are charcoal, not pink.
- **One pink fill chip** (`--accent-fill`, charcoal text) on the single item that earns
  it: the lead, "Trending #1".
- **Sage chips** (`--accent-secondary-fill`, charcoal text) for kind and availability:
  "Film", "Series", "Now at home".
- **Genre tags** in the pale pink tint (`--accent-dim`, charcoal text), so genres don't
  read as a state like Watched or On your watchlist.
- **Add to watchlist** has one look everywhere: the title panel's cream pill with the
  bookmark (`.panel-pill`, `.panel-pill--sm` in tight rows), sage with a check once saved.
  Over artwork it sits on `--surface`. It is never the pink primary: pink stays for logging
  what you watched.
- **The secondary button** is the cream pill (`--surface-sunken`, charcoal text), "See
  what's on". The pink primary button appears in a section only when the action is the
  point of the section (the hero, the sign-up), not beside a panel.
- **Pink as type** (`--accent`) is reserved for the smallest cues: an eyebrow, a date,
  a live dot. It does not appear in this panel at all, and that is correct.

## Shared foundations

### Typography: two faces, two jobs

- `--font-display` (Gabarito 700, tracked `--font-display-tracking`, `−0.03em`): the
  wordmark, page titles, section headings, panel titles, rank numbers, and the former
  serif uses (quotes, notes, review slips, avatar initials). Quoted speech is Gabarito 500
  in quotation marks; there is no italic face.
- `--font-sans` (DM Sans): body, controls, forms, navigation, metadata, dense UI.
  `--font-sans-tabular` for figures that must line up.
- Instrument Serif was retired on 16 Sep 2026. Don't bring a serif back.
- On the marketing site the same two are `--display` / `--sans` in `apps/website/theme.css`.

### Color roles

The full list, with values per theme, is `tokens.js`. Grouped by job:

- **Ground and ink:** `--bg`, `--surface`, `--surface-raised`, `--surface-sunken`,
  `--text-primary`, `--text-secondary`, `--text-muted`, `--border`, `--border-strong`,
  `--border-control`.
  `--border` and `--border-strong` are hairlines for dividers, cards and pills that a
  label already identifies. `--border-control` is the outline of a control that is
  recognised by its edge (a search or text field, an empty select circle, an empty
  episode check) and clears 3:1 on every ground in all 12 themes. Do not use it for
  dividers. Added 15 Dec 2026 with the Figma library; search fields, text inputs,
  selects, empty checks and radios, and the empty episode check use it on web and iPhone.
- **Pink, type and line:** `--accent`, `--accent-text`, `--accent-dim`, `--rating`.
- **Pink, surface:** `--accent-fill`, `--accent-fill-hover`, `--on-accent-fill`,
  `--artwork-fill`, `--artwork-fill-hover`, `--on-artwork-fill`, `--highlight`.
- **Sage:** `--accent-secondary`, `--accent-secondary-dim`, `--accent-secondary-fill`,
  `--on-accent-secondary-fill`, `--accent-secondary-tint` (a card ground, solid per theme).
- **Over imagery:** `--image-scrim`, `--image-text-primary`, `--image-text-secondary`,
  and for the Stage B cards `--image-ink` (the charcoal under artwork, and text on a cream
  chip), `--image-chip` (a round button, badge or tile on artwork), `--image-shade` and
  `--image-scrim-solid` (what scrims fade into), `--image-hero-ground`, and the hand-authored
  `--image-top-scrim`. They are the same in every theme. For another strength, mix the token
  (`color-mix(in srgb, var(--image-ink) 55%, transparent)` on web, `alpha(colors.imageInk, 0.55)`
  on iPhone); do not retype it as `rgba()`.
- **Meaning, not decoration** (permitted outside the accent rules because they carry information):
  - Guide and time: `--chip-now`, `--chip-today`, `--chip-tomorrow`, `--chip-soon`,
    `--chip-cinema`, `--chip-streaming`, `--epg-bar-stream`, `--epg-bar-broadcast`.
    (`--chip-episode` survives only for the social card templates in `marketing/templates`; the apps don't use it.)
  - Watch state: in progress (Watching) is the accent (`--accent-dim` with
    `--accent-text`), since it is progress; done is `--status-watched` (and `-dim`).
    The indigo `--status-watching` is retired in the apps (Nov 2026).
  - Outcome of an action: `--success`, `--success-dim`, `--success-border`; `--danger`,
    `--danger-dim`, `--danger-border`. Danger is also the color of a control that deletes,
    removes or signs out (see above). Success and watched share a green today on purpose;
    keep them separate tokens so either can move.
  - Profile badges: `--badge-premium` (blue, paid Premium) and `--badge-supporter`
    (pink, Ko-fi supporter). Two different things, so two different hues.

### Spacing and shape

- **Spacing** (`spacing` in `tokens.js`): `xs` 4px tight chip and icon gaps · `sm` 8px
  compact internal spacing · `md` 12px dense cards and small toolbars · `lg` 16px default
  card and form padding · `xl` 24px panel and section spacing · `xxl` 32px+ hero and
  major layout separation.
- **Radii** (`radii` in `tokens.js`): `--radius-badge` 10px chips and badges ·
  `--radius-md` 16px cards, panels, inputs, rows, swatches · `--radius-lg` 24px sheets and
  larger containers · `--radius-pill` buttons and filter controls.
  Cards and panels are 16px on both surfaces: `--radius-md` in the app, `--r-md` on the
  website. That includes the website's `.card`, the homepage's `.hx-card` and `.pm-tile`,
  its full-width section bands (`.hx`, through `--box-radius`) and the footer panel
  (Savannah, 21 Nov 2026; they were 20 to 28px until then).

### Components

Marketing in `apps/website/ui.css`, the app in `app.css` and co-located component CSS.

- **Buttons** follow the button system below. Five variants, one pill.
- **Chips** are small pills in the deeper cream; the pink fill marks the lead, the sage
  fill marks kind and availability, the pale pink tint marks genre.
- **Cards and panels** are the deeper cream with no border and no shadow. Rows inside
  them separate with a hairline.

### Buttons

One button system on web and iPhone (Savannah, 24 Dec 2026: "the buttons are all
different colours, shapes and styles and I don't want this to ever happen in my app,
everything should be consistent and clean"). The names live in
[`packages/core/buttonVariants.js`](../../packages/core/buttonVariants.js). Web draws them
with the `.btn` family in `apps/web/src/styles/app.css` (or
[`Button.jsx`](../../apps/web/src/components/Button.jsx)); iPhone with
[`components/Button.tsx`](../../apps/mobile/components/Button.tsx) (`TextLink` is its text
variant set inline).

| Variant | Web class | Looks like | Use it for |
| --- | --- | --- | --- |
| primary | `btn btn-primary` | `--accent-fill`, `--on-accent-fill` text | The one main action of a screen, sheet or dialog: Save, Sync now, Subscribe, Import. **At most one per screen.** |
| secondary | `btn btn-secondary` | `--surface-sunken`, `--text-primary` text | Every other action: Import history, Retry, Share, Back. |
| outline | `btn btn-outline` | no fill, 1px `--border-strong` (the on state `--text-primary`) | Only on/off actions in a row, carrying `aria-pressed`: Follow, alerts, a saved toggle. |
| text | `btn btn-text` | no fill, no line, no underline, `--text-secondary` text; `--surface-sunken` on hover | Low emphasis beside or under another button: Cancel, Not now, Skip, a second way forward in a dialog. |
| danger | `btn btn-danger` | `--surface-sunken`, `--danger` text; `--danger-dim` on hover | Remove, delete, disconnect, revoke, sign out, and the confirming button of an "are you sure?". Never the accent. |

- **Two sizes**, the Stage B frames' scale. Regular (`btn`) is 44px tall with a 15px
  label, for standalone actions; compact (`btn btn-sm`) is 32px with a 13px label, inside
  rows, cards and dense toolbars (44px to tap on touch widths). There is no third size:
  `.btn-xs` was folded into compact.
- **Over artwork** (a hero, a poster card) add `btn-on-image` to secondary, outline or
  text: the same variant on the dark image chip (`--image-chip`) so it reads on any image.
  A modifier, not a sixth variant.
- **One shape:** `--radius-pill`. Sized to the label, never full width (the sheet action
  row above is the one exception), and the label never wraps (`white-space: nowrap`).
- **Disabled** is the same variant at half opacity. **Focus** is the 2px `--accent` ring.
- **A confirm dialog** ends in Cancel (text) and the action (primary, or danger when it
  takes something away), as `ConfirmModal` does.
- **Underlined text used as a button becomes the text variant.** A real link in a
  sentence stays a link.
- **Not buttons:** icon-only buttons, tabs, steppers, tick boxes, chips and whole rows
  or cards that open something keep their own classes. They are listed, with the reason,
  in `CONTROLS` in `scripts/check-buttons.mjs`.
- **Retired:** `.btn-accent` (white on the type pink), `.btn-ghost` (became outline for
  toggles and text or secondary elsewhere), `.btn-xs`, `.onboarding-cta`, mobile's `ink`
  (charcoal) variant, and the per-screen families `tb-btn` (title page), `fy-btn` (For
  You), `hb-btn`/`hb-link` (Home), `pf-btn` (profile), `tr-btn`/`tr-cta` (trial sheets),
  `pw-cta` (paywall), `shb-btn` (share card), `im-button`, `isp-link`, `lb-line-btn`,
  `ss-link`, `ij-link`, `settings-text-action` on buttons, `upgrade-sheet-link` and
  `person-follow-link`. Stage B's outlined white "secondary" is now the deeper cream, as
  this file always said.
- **The guard.** `pnpm run buttons:check` fails the build on a new `<button
  style={{…}}>` that paints a background, radius or underline, a new one-off button class
  on web, or a new pink-filled style on iPhone outside `Button.tsx`. See
  [`docs/ops/ci-sync-guards.md`](../ops/ci-sync-guards.md).

## Shared interaction rules

- **Motion explains a state change before it decorates.** Fast interactions use
  `--transition-fast` (0.15s); larger surface transitions use `--transition` (0.3s on
  `--ease`). Nothing bounces on routine navigation.
- **No loading screens** (Savannah, 1 Jan 2027). While a page, sheet or section waits
  for its content the app draws nothing: no wordmark loader, no spinner, no grey
  placeholder shapes. The background shows and the content appears when it is ready.
  Use `Waiting` (`apps/web/src/components/Waiting.jsx`,
  `apps/mobile/components/Waiting.tsx`), which holds the space and tells a screen reader
  something is loading. The one exception is a control the person just pressed: a busy
  button or a running import still shows it is working (`PlotLoader` at button size on
  web, `Spinner`), because without that a press looks like it did nothing.
- **Icons** stay monochrome and lightweight until hover, focus or active state.
- **Buttons are compact and sized to their label, never full-width** (web and website;
  on iPhone a full-width main button in a sheet or form is normal). The one exception
  is a bottom sheet's action row: when a sheet ends in a pair of actions they may share
  the row in equal widths inside the sheet's padding. A row of two, not one stretched
  button, and for sheets only (Savannah, 2 Oct 2026).
- **Customize**, on every page that has one (Home, My Lists), is a quiet text action
  centered at the foot of the page, at every width on web. Not in the title
  bar, a top toolbar or a side card (Savannah, 12 Nov 2026). On iPhone it goes where iOS
  would put it.
- **Pop-up headers** on web (dialogs, bottom sheets, full-page sheets): the title on the
  left, the word Cancel on the right (Savannah, 12 Nov 2026). This covered iPhone too
  until 22 Dec 2026; iPhone sheets and alerts now use the system's own header and buttons.
  - A picker that applies as you tap says Done instead of Cancel.
  - The header never holds Save. A pop-up that edits something has its one main button
    bottom right, and nothing is kept until it is pressed.
  - A confirm pop-up ends in Cancel and the action side by side, with no header Cancel.
  - The title panel and other long-form panels keep their ✕ over the artwork.
  - Components: `SheetHeader` / `ResponsiveDialog` / `DialogActions`. The iPhone's
    `ModalHeader` / `PageSheet` / `BottomSheet` / `useDialog` still exist and are being
    replaced by system sheets and alerts; do not extend or restyle them.

### On iPhone

Decided 22 Dec 2026: share behavior, not screens
([ADR 0002](../adr/0002-share-behavior-not-screens.md)). The order of work is in
[`docs/ops/iphone-system-ui-plan.md`](../ops/iphone-system-ui-plan.md).

- **The system draws the chrome.** Tab bar, headers and back, search field, sheets,
  alerts, menus, text fields, switches and chrome icons (SF Symbols) are Apple's. Text
  follows the phone's text size setting (Dynamic Type). Do not redraw any of them, and do
  not port a web layout or a web control.
- **Plot draws the content and the identity.** These stay: the lowercase plot wordmark
  (`PlotWordmark`, from `packages/core/wordmark.js`), the app icon and its alternates,
  the one 2:3 poster for every media, lists, title pages, share cards,
  the tokens in `tokens.js` (cream ground, charcoal ink, sage for availability), and the
  brand color on the primary action.
- **The color rules above still apply to everything Plot draws**: the accent is earned
  and marks the primary action, delete and sign out are the danger red (the system
  destructive style in an alert), genre tags and sage chips as described.
- **System surfaces use Apple's materials.** Bars, sheets and alerts take the system's
  light and dark, and a Premium theme reaches them only through the tint color. The warm
  palette is for content.
- **System text is plain text.** A system alert or header title says "Plot"; the
  lowercase mark is only for the drawn wordmark.
- **Glass is Apple's Liquid Glass, through one component** (Savannah, 26 Dec 2026, who
  asked for more glass and chose Apple's own). `apps/mobile/components/GlassSurface.tsx`
  draws the system's Liquid Glass on iOS 26, the system blur before it, and a solid
  surface with Reduce Transparency on. Everything that floats over content uses it: the
  tab bar, Home's describe field, the toasts, and the round buttons and pills on artwork
  (`onArtwork`, drawn dark so the cream image ink reads). Pages on the cream ground stay
  flat: glass with nothing behind it is only a grey box. Do not hand-draw a second blur.
  The tab bar's glass still becomes the system tab bar's job at step 5 of
  `docs/ops/iphone-system-ui-plan.md`.

## Accessibility contract

- WCAG 2.2 AA contrast: 4.5:1 for normal text, 3:1 for large text, 3:1 for essential
  non-text controls and focus indicators.
- Every keyboard-operable control has a visible `:focus-visible` treatment that no
  outline reset removes, in both themes.
- Never communicate status, selection or progress through color alone; pair it with
  text, an icon, a shape or a checkmark.
- Touch targets give at least 44×44 CSS px of hit area. A compact control may expand its
  hit area invisibly to get there.
- Honor `prefers-reduced-motion: reduce`: remove non-essential transforms and staggered
  animation, keep state changes and loading feedback.
- Text over posters and backdrops follows the imagery recipe above and must stay readable
  against the actual image, not a placeholder.

## Reusable patterns

Reuse these rather than re-deriving a near-miss. The first three came from the title
panel redesign (savblack/PLOT#976, Sept 2026). All follow the standing rules: flat,
structure from hairlines and surface tokens, the accent for progress (every progress fill
uses `--accent`, one pink on both apps) and otherwise reserved for interaction and hierarchy.

- **The pinned foot bar** (`.foot-bar`, `TitleFootBar.jsx`, state in
  `packages/core/useTitleFootBar.js`). A `position: sticky; bottom: 0` bar inside the
  panel's own scroll container, on `--surface-sunken` with one `--border` hairline on top,
  so the one thing we most want from the reader is never out of reach. It opens folded to
  its head line and slides open once the panel scrolls; tapping the head line folds or
  opens it by hand for the rest of the session, and a panel too short to scroll opens it
  straight away (#1811, Nov 2026). One grid in every state: a head line (Watched it? or
  Thoughts?, with the watch chip on the right), the stars with the one next action beside
  them, then a Review box and a Private note box once the title is watched. The icon
  carries the affordance on the boxes (plus when empty, pencil when written); the only
  button copy is the single next action while unwatched. Editing replaces the stars and
  boxes with one editor that grows upward on a panel and is a bottom sheet on a touch
  device. The Review box is solid and accented; the Private note box is outlined and
  muted, so the two never read as the same kind of thing. Use it for the panel's primary
  contribution, not navigation or a second row of actions.
- **Disclosure cards** (`.panel-card` + `.panel-disclosure`). A sunken card whose header
  is a bare `<button>` carrying `aria-expanded`, with the chevron as a direct child
  (`.panel-disclosure > svg`, scoped so it doesn't recolor icons inside the row). Collapsed,
  the header keeps the answer visible in miniature (Where to watch shows overlapped provider
  marks), so collapsing hides detail, never the fact. Prefer it to a tab or jump link when
  a section is long but its summary is one glance.
- **The segmented run bar** (`.collection-run-seg`). Progress through a countable set is
  one segment per item: 8px tall, pill radius, `--accent` when done and a 12%
  `--text-primary` mix when not. It reads as "three of seven films" without a label. A
  continuous bar is still right for progress through one thing (an episode, an upload).
- **One poster for every media** (Savannah, 6 Dec 2026). A movie, a show, anime, a book,
  an audiobook, a comic, a game and a podcast are all drawn as the same upright 2:3 poster:
  on web the shared `.media-card-img` frame with `.media-card-title` and `.media-card-meta`
  under it. No per-media shapes (no episode stack, book spine, cartridge corner, sound band
  or round podcast tile), no 3D and no gloss. Audiobook and podcast covers are square, so
  they are zoomed to fill the frame (`object-fit: cover`) and lose their sides; they are not
  letterboxed and they do not stay square. Because the shape no longer says what an item
  is, the line under the title does, in words ("Audiobook · Listening"). For books,
  audiobooks and games that line and the progress bar come from `libraryCard` in
  `packages/core/mediaShelves.js`; the first screen built this way is the Books, games and anime
  tab of Library (`MediaLibraryView.jsx`), and each item's own page is the second
  (`MediaItemPage.jsx`); both are hidden whenever `MEDIA_CATALOG_ENABLED` is off.
  The agreed picture is the frame "FINAL / Media display (decided 6 Dec 2026)" in the
  Plot design system Figma file; the older shape and ticket concepts there are marked
  "NOT USED". Do not re-propose a shape per media.
- **Shared building blocks:** `PlotLogo` for the wordmark, `PlotLoader` for a busy button, and
  the same button families, input treatments, chips, legal-page layouts and quiet
  empty-state tone on the web app and the website.

## Surface ownership

- **Always shared:** logo, loader, typography, color roles, spacing rhythm, radii,
  borders, the accent and shadow rules.
- **Shared on web and the website only:** buttons, inputs, link treatment.
- **iPhone:** navigation, bars, sheets, alerts, menus, text fields and chrome icons are
  the system's ([On iPhone](#on-iphone)).
- **Shared with freedom:** poster walls, hero art, editorial copy and empty-state
  illustration may vary if they sit on the shared tokens.
- **App-specific:** app shell, tab bars, guide rails, calendar controls, media chips,
  management flows.
- **Marketing-specific:** campaign storytelling, large hero composition, conversion sections.

Keep these aligned first whenever the system moves: auth pages, the public
placeholder/profile route, the web app shell header and drawer, legal/support pages, and
logo and loader usage everywhere.

## Changing the system

1. Edit the canonical source (`packages/core/tokens.js` for shared values, or the owning
   platform file for platform-specific presentation).
2. Regenerate managed CSS with `pnpm run tokens:build`; never hand-edit the generated block.
3. Update the living reference page and this file when a role, rule or usage boundary
   changes. Record who approved it and when, as the dated rules above do.
4. Run `pnpm run tokens:check`, `pnpm run tokens:marketing` and `pnpm run check`, plus the
   unit and type checks for the affected platform.
5. Review light and dark themes, keyboard focus, reduced motion and real image surfaces
   before merging.

Keep deprecated tokens or patterns documented until their consumers are removed, and
bump `last_reviewed` above with the next design-system review.

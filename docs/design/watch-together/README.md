> **Archived 2 Dec 2026.** Watch Together and Compare were removed from the app.
> The design below is kept for historical reference only.

# Plot Watch together design

Design spec for the Premium "Find something you both want to watch" feature
(`watchTogether` in `packages/core/copy/plansPage.js`). Built on web behind
`SHOW_WATCH_TOGETHER`; see Implementation status.

The live design canvas is the source of truth for visuals:
https://claude.ai/artifact/Rkjq4wowEoRBv3abn8yrmy (private; share it from the
canvas before linking it elsewhere). `canvas/` holds a snapshot of its board
sources for reference. They are Design canvas components and need the canvas
runtime, so they don't open as standalone pages. All names, counts and titles
are fictional placeholders; posters are colour blocks, not TMDB artwork.

## Screens

| Board | Screen |
| --- | --- |
| H | Hub at `/together`, a Premium item next to Just Decide |
| I | Who's watching? people picker |
| J | Invite to watch together, with Suggested |
| 0 + invite tile | Entry tile on a friend's profile, five states |
| E, F | Sam's request notification and accept sheet |
| G | Settings › Privacy › Watch together |
| A | Overlap list for two people |
| C | Yes-or-no swipe session for two people |
| D | Group matches for three or more people |
| K, L, M | Make a shared list, Sam's notification, the shared list |
| N | Session invite notifications (live, and ended) |
| O | "Saved by Sam too" on a title page |
| Nav icons | Six icon options; the sofa was chosen |

## Paths

- Hub → Who's watching? → one person: Decide together (C), or browse (A).
- Hub → Who's watching? → two or more: See group matches (D).
- Hub → a person → A. Friend's profile tile → A once paired.
- Hub Suggested banner, hub Invite, picker "Invite someone new" → J.
- Hub Requests → G. Notifications → E → F.
- A → Make a shared list → K → M. Sam gets L → M. After a list exists, A
  shows "Open your shared list" instead.
- Session invite (N): "Jess started deciding what to watch" → Join → C, or
  "Jess is deciding with you and Priya" → Join → D. Ended sessions show
  "Ended" with no Join button.
- Title page (O): "Saved by Sam too" → A. With two or more partners, "Saved
  by Sam and Priya too" → the picker. Only shown for people you already
  watch together with.

## Free and Premium views (Oct 2026 redesign)

Canvas: https://claude.ai/artifact/5eBwGMmLa6fQh7PWraSEuW (web and mobile boards
for the start page and the hub, Free and Premium). Each screen has one dark
"ink" card holding the one primary action, and grouped lists below it.
- Start page (nobody to watch with yet): hero with search, invite link and
  example pairing; "Start with people you follow" with overlap counts; the
  demo. Free adds one Premium card; Premium gets a dismissible green welcome
  instead. No "How it works" steps and no "Got an invite?" banner.
- Hub (has partners): Free with everyone waiting shows "Decide what to
  watch." and Get Premium; partners are tagged "Needs Premium" and aren't
  links (the overlap page is locked). Premium shows Who's watching? chips
  (first partner preselected) and Decide with Sam / See group matches. Side
  column (stacked on mobile): invite search and link, up to 3 suggested.
- Web: `WatchTogetherStart.jsx`, `WatchTogetherView.jsx`, `useInviteShare.js`;
  stories `Watch together/Start` and `Watch together/Hub`. Mobile:
  `components/watch/WatchTogetherStart.tsx`, `WatchHub.tsx`, ink pieces in
  `WatchChrome.tsx`.

## Ways in

- Nav item Watch together (`/together`) next to Just Decide, with a Premium
  badge. For Free users it should open the plans page, like Just Decide's
  try-first pop-up.
- A friend's profile (invite tile).
- Notifications: requests, shared lists and live sessions.
- Settings › Privacy › Watch together.
- Suggested, invite links and "Not on plot yet?" share links.
- My Lists, for shared lists.
- A title page's "Saved by Sam too" row.
- Proposed, not yet designed: a "Who's watching? Just me / With someone"
  first step in Just Decide, and a link from the Premium plans page.

## Mood step (Nov 2026)

Before a two-person session, "What are you in the mood for?": Movies, TV or
both, any number of Just Decide's mood chips, and My services. Each chip shows
how many shared titles it keeps and is greyed out at 0. When the choices keep
nothing, a card offers the single changes that bring titles back, with counts.
"Skip this and swipe all N" starts the plain session. The deck is only what
fits (`start_watch_together_session_filtered`), and the choice is stored on
the session so both people see "You picked" / "Sam picked" above the cards.
Every "Decide together" button and "Start again" go through it
(`/together/decide/:username`). Mockup:
https://claude.ai/code/artifact/46bf5f35-a5ba-4a09-99c3-5483daa5c466 (private).

- Moods are the genres `list_items` stores (`packages/core/moodGenres.js`).
  For shows, Romantic and Scary drop out and Gripping is Crime or Mystery:
  those need TMDB keyword lookups the database can't do.
- No "Under 2 hours": runtime isn't stored. A later step would need TMDB
  details for every shared title.
- The merged Decide page in the same mockup was not built; Just Decide and
  Watch together stay two Premium features.
- Web: `WatchTogetherMood.jsx`, story `Watch together/Mood step`. Mobile:
  `components/watch/WatchMood.tsx`, route `(app)/together/decide/[username]`.

## Nav icon

The sofa, drawn to match `apps/web/src/components/navIcons.jsx` (24px grid,
2px stroke, round caps and joins, `currentColor`):

```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" />
  <path d="M3 13a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  <path d="M6 19v2" />
  <path d="M18 19v2" />
</svg>
```

Mobile needs the same icon in `apps/mobile/app/(app)/_layout.tsx`.

## Rules agreed with Savannah

Requests and consent
- A watch together request is its own consent step, separate from follow
  requests. Accepting never creates a follow, and following never pairs you.
- One of you needs Premium (decided 2026-09-26). Anyone can send a request or
  an invite link, and pairing is free. Deciding together (shared titles,
  sessions) needs Premium on at least one side, so two Free members can pair
  and it starts working when either upgrades. Shared lists still count
  against the creator, who needs Premium to make one.
- Declines are silent. Requests expire after 30 days. Stopping is instant and
  unannounced; blocking also ends it.
- Who can send you requests: anyone who can see my profile (default), only
  people I follow, or no one.

Privacy
- Private profile: the partner sees titles on both watchlists and picks in
  shared sessions. An opt-in "Also share my full watchlist" is off by default,
  except between people who follow each other (decided 2026-10-04): the accept
  sheet starts it on (still one tap to turn off, with "On because you follow
  each other"), and the migration 20261004100000 turns on the sender's side
  when a mutual-follow pairing is accepted. The start and invite screens tell
  the sender this before they invite. Settings still lets either person turn
  their own sharing off.
  Since `20260927160000_watchlist_visibility.sql` the watchlist has its own
  setting ("Who can see your Want to Watch": everyone, followers, selected
  people, only me), and a private profile starts at only me. The switch adds
  that partner to the owner's selected people, the same list Settings ›
  Privacy edits, and moves "only me" to "selected people". It's hidden when
  the watchlist is already open to everyone.
- Public profile: don't mention watchlist sharing (it is already public); the
  accept sheet says they won't see "any lists you've set to private" or
  private notes. The per-person watchlist switch in G only shows for private
  profiles.
- The overlap must come from a server function that checks for an accepted
  pairing. Don't widen existing list or watchlist read policies.

Invite tile states (friend's profile)
- Free viewer: can invite; the footnote says one of you needs Premium to
  decide together.
- Premium, public friend: count shown, "Invite Sam to watch together".
- Premium, private friend: no count until accepted.
- Request sent: "Watch together request sent. Sam needs to accept before you
  can choose together."
- Paired: "See what you both saved".

Suggested (J and the hub banner)
- At most 5 people, name and Invite button only, no reason line.
- Rank mutual follows first, then one-way follows. Within each group, rank by
  watchlist overlap only when that watchlist is public.
- Private profiles you follow may appear, with a count: since 2026-09-26
  accepted followers can already see a private watchlist, so the count reveals
  nothing new (20260927150000). Private profiles you don't follow never show one.
- Never suggest people already paired or pending, anyone blocked either way,
  anyone whose request expired or was cancelled in the last 60 days, or anyone
  whose request setting excludes you.

Deciding
- Two people: yes-or-no swipe session. Swipe right or tap the heart for
  "I'm in", swipe left or tap X for "Not feeling it". A match holds the card
  with "You're both in". Progress is a small "7 of 14" counter on the card.
- Three or more: no voting. Group matches lists titles saved by everyone, then
  titles saved by some. Filters are Movies and Shows only.
- Copy avoids "movie night" (it may be a show, and not at night): session
  header "Deciding with Sam", group kicker "Deciding together", hub card
  "Decide what to watch".

Shared lists (from A)
- Default name is "[creator's name] and [partner's name]", editable.
- Start with the titles you've both saved (default) or empty.
- People you already watch together with can be added, with no second
  accept. Members join for free.
- Collaborative lists (PLO-525): the host needs Premium, friends join free.
  Any list's owner can choose Invite people: a Premium owner gets a reusable
  invite link (anyone signed in can join from it, Free included) plus their
  partners to add; a Free owner gets the upgrade sheet. Premium is checked on
  the owner, never the person joining. Existing lists are grandfathered: if
  the owner is on Free or lapses, everyone already on the list keeps editing,
  but nobody new can join or be added.
- The list counts only against the creator. It doesn't update itself; that
  would be a smart list, which is out of scope.
- Creator: Rename, Add people, Delete list. Member: Rename, Add people, Leave
  list.

## Related work

- Taste overlap moved to Deeper stats, in its own canvas and session.
- Public/private profile and list visibility is being cleaned up in a separate
  session. Revisit the privacy copy above once that model is agreed.

## Implementation status

Web and mobile, behind `SHOW_WATCH_TOGETHER`. Both flags are true. Web has been on since PLO-515. Mobile turned on in PR 1345 (squash `588dcbfcd`, 2026-10-16).

- Phase 1 (`20260927100000_watch_together.sql`): requests, pairings, share
  full watchlist, shared titles for two people or a group, Suggested, hub,
  picker, invite, profile tile, accept dialog, notifications, settings.
- Phase 2 (`20260927110000_watch_together_sessions.sql`): the two-person
  yes-or-no session and its "started deciding" notification. The deck is a
  shuffled snapshot of titles you've both saved. Neither person sees the
  other's individual votes, only progress and matches. Live updates are a
  Realtime broadcast ping (no data) on `wt-session:<id>`, with a 5 second
  poll as a fallback. Sessions end after 12 hours, when either person ends
  them, when a new one starts, or when the pairing ends.
- Phase 3 (`20260927120000_watch_together_shared_lists.sql`): shared lists
  and "Saved by Sam too". A shared list is a custom list with members, made
  from the overlap list (name, a head start from what you've both saved or
  empty, and partners to add). Items keep the owner's `user_id` so the
  existing owner foreign key stays; `added_by` records who added a title.
  Members read through new select policies and write only through security
  definer functions. It counts only against the creator's allowance. The
  title panel shows "Saved by Sam too" above Where to watch when a partner
  has the title on their watchlist and so do you.
- Shared list titles show "Added by you" or "Added by Sam". The data export
  (`supabase/functions/export-user-data/collect.js`) includes Watch together
  pairings, sessions, votes, list memberships and the shared lists you're on
  but didn't create.
- One of you needs Premium, and invite links
  (`20260927130000_watch_together_free.sql`). Requests no longer need
  Premium; `list_watch_together` returns `can_decide`; `suggest_watch_together`
  returns `overlap_count` (public watchlists only). Invite links are reusable,
  one per person, at `/watch-with/<username>/<key>`: the random key is what
  makes a link work, so a username alone can't pair with anyone. Accepting a
  link pairs you straight away (sharing it is the owner's consent). Reset in
  Settings › Privacy › Watch together. Link previews come from
  `functions/watch-with/[username]/[key].js`.
- Fixes (`20260927140000_watch_together_visibility_and_stop.sql`):
  `can_see_full_watchlist` uses `can_view_profile`, and stopping watching
  together removes each person from the other's shared lists, as blocking
  already did.
- Watchlist visibility (`20260927160000_watchlist_visibility.sql`): the
  per-partner share flags move onto `watchlist_viewers` and the
  `*_shares_full` columns are dropped. `can_see_full_watchlist`, overlap
  counts and `taste_overlap` all use `can_view_watchlist`.
- Start page (`WatchTogetherStart.jsx`): what anyone with nobody to watch with
  yet sees at `/together`. People you follow with titles in common (private
  profiles say "Shows once they accept"), or a pitch if you follow nobody;
  an example and a five-card demo from your own watchlist; how it works; the
  invite link; "Got an invite?". Free members also see Get Premium. Mobile
  stacks; from 900px the people and invite link sit side by side.
- Collaborative list invites
  (`20261001140000_collaborative_list_invites.sql`): one reusable link per
  list at `/join-list/<key>` (`user_custom_list_invites`, no client policies),
  `my_list_invite` and `reset_list_invite` (owner only; getting a link needs
  Premium), `list_invite_preview` (signed out too, block filtered),
  `accept_list_invite` (needs a Premium owner) and `list_host_is_premium`.
  `add_shared_list_member` now also needs a Premium owner. Web:
  `CollaborativeListParts.jsx`, `ListInvitePage.jsx`; rules in
  `packages/core/listInvites.js`. No owner notification on join yet.
- Mobile (PR 1345): drawer, profile tile, shared lists, related alerts, the compare link, and Settings › Data & privacy. That privacy group is who can send requests, stop, share the full watchlist, and reset the invite link. Inviting and pairing stay free. Deciding still needs Premium on at least one side. There is no Expo OTA, so phones already installed show this after the next build. Home shows a dismissible Watch together card until that device dismisses it. A two-account pass is still open.

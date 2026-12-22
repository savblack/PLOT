# Issue tracker: Linear

Plot's tracker is Linear: the project **Plot** in the **Susumu House** team. Use the
Linear connector for every read and write. Do not ask Savannah for an API key.

GitHub Issues is retired (22 Dec 2026). Nothing new is filed there, by a person, an
agent or a workflow, and no automation opens, comments on or closes a GitHub issue. The
issues that were open were closed that day. Old issue numbers in code comments and
commit messages (`#1631`, `savblack/PLOT#922`) still resolve on GitHub as history: read
them with `gh issue view <number> --comments`, but do not reopen or comment on them.

Pull requests stay on GitHub.

## What goes in Linear

- **An issue** for real work: a leftover from a session, or something that comes from
  user feedback or user data. Give it a plain-English title, say why it matters, and
  add a before and after screenshot when it is closed.
- **A source label** on every issue, saying where it came from (user data, user
  feedback, a competitor idea or update, automation). Use the labels that already exist
  in the Plot project. Do not invent a near-duplicate.
- **Ideas do not get an issue.** A feature idea with no user behind it yet ("a
  competitor has this") goes into the Linear document **Opportunities**, attached to
  the Plot project. That keeps the issue list short.

Content work (social, articles, trailers, newsletter) is not tracked in Linear. It
stays on the Notion Plot board.

## Problems found by automation

Automation files nothing, in Linear or anywhere else. A problem either sends the one
urgent email or shows in the weekly report. See `docs/ops/monitoring.md`. If the report
shows something that needs work, a person or an agent creates the Linear issue then.

## When a skill says "publish to the issue tracker"

Create a Linear issue in the Plot project, with a source label.

## When a skill says "fetch the relevant ticket"

Read the Linear issue through the connector. If the reference is an old GitHub number,
read it with `gh issue view <number> --comments`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

A bare `#42` in this repository is a GitHub pull request, or a GitHub issue from before
22 Dec 2026. Resolve it with `gh pr view 42` and fall back to `gh issue view 42`. Linear
issues have their own identifiers.

## Wayfinding operations

Used by `/wayfinder`. The earlier map was a GitHub issue,
[Map: PLOT relaunch](https://github.com/savblack/PLOT/issues/474), with child issues
as tickets. It is history now. A new map is a Linear issue in the Plot project with
sub-issues as its tickets, and Linear's own "blocked by" relation for ordering. Claim a
ticket by assigning it before any work, and resolve it with a comment and by closing
it.

## Related

Research notes produced by `/research` live in `docs/research/`.

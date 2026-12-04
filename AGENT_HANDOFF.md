# storybook-figma-scope

Status: active
Branch: agent/2026-12-04-storybook-figma-scope
Worktree: ~/Developer/PLOT-worktrees/2026-12-04-storybook-figma-scope
Updated: 2026-12-04

## In plain words

Storybook for the web app now holds only components that are shared, interactive or stateful. Full screens and static layouts were removed from it because they live in Figma now. Stories for components that exist in Figma have a "Figma" button in the Storybook toolbar that opens the matching component.

Savannah has nothing to do except review the pull request. This is not merged.

## Goal and owner

Goal: bring the web Storybook in line with the Figma design system (see the Notion card "Handoff: Plot design system in Figma (Core redesign)" on the Plot Project board). Owner: Savannah. Agent: Claude Code.

## Done

- Removed 16 page and static stories, all with zero interaction tests: CalendarMyDates, HistoryView, InsightsView, NotificationsView, Onboarding, PublicProfilePage, SettingsView, TonightView, YourPeopleView, HomeLook, HomeShelves, FinishingTouches, NewReleasesFilterPanel, UpcomingSuggestions, StreakToast, PlotLogo.
- Added 8 component stories: Segmented, SearchField, EmptyState, KebabMenu, Avatar, ListCover, Icon, StarIcon. Three have interaction tests (Segmented, SearchField, KebabMenu).
- Added `apps/web/src/stories/figma.js` (name to Figma node map and the `figma()` helper) and `apps/web/.storybook/manager.js` (the toolbar button). No new dependency.
- Linked 25 stories to their Figma component (17 existing, 8 new).
- Fixed one stale doc reference in `docs/premium/features-to-build.md`.

## Checks

- `pnpm run check`: pass.
- `pnpm run copy:check`: pass.
- `pnpm run test-storybook:web`: 70 tests passed across 16 files.
- `pnpm --filter @plot/web run build-storybook`: pass.
- Opened Storybook locally: the Figma button shows on a linked story (Segmented) and is absent on an unlinked one (Episode alerts). No console errors.
- Not run: Chromatic (out of quota, see memory), Playwright smoke (no app code changed).

## Deliberately not done

- Kept `DesignSystem`, `MyListsView` and `SmartLists` stories even though they are page-like, because they hold 7, 8 and 18 interaction tests. Removing them would drop that coverage. Next step is to move those tests onto component stories, then remove the page ones.
- No story for `MediaCard`: it needs TMDB data and signed-in hooks, and stories must not hardcode TMDB ids or poster paths.
- No stories for components that exist only in Figma so far: Button (web has CSS classes only), ForYouFeedCard, ShelfHeader, UpNextCard, Cover, WebNav, TabBar. See GitHub issues 1871 to 1876.
- Mobile and website Storybooks are untouched.
- `@storybook/addon-designs` was not added: its current release needs Storybook 11 and this repo is on 10.

## Next action

Savannah reviews the PR. After merge, pick up moving the MyListsView and SmartLists interaction tests onto component stories.

## Approvals

Given: do this work (Savannah, 2026-12-04). Not given: merge.

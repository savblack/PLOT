# ADR 0002: Web and iPhone share behavior, not screens

- **Status:** accepted
- **Date:** 2026-12-22
- **Decided by:** Savannah (author)

## Context

The standing rule was "mobile copies web": the website app was the reference for the
iPhone app's layout, navigation shape and controls. Following it produced a second full
UI on top of `@plot/core`. On 22 Dec 2026 `apps/mobile` held 41,948 lines of code in 230
files, and it draws its own tab bar, headers, back gesture, sheets, confirm boxes, menus
and icons. Each of those is something only Plot can fix when a new iPhone or iOS version
changes. Nothing tests the iPhone app automatically; type checks and lint are the whole
safety net.

The shared part works. Rules, data and wording live in `@plot/core` and both apps read
them.

## Decision

**Share behavior, not screens.**

- Keep Expo, React Native, TypeScript and `@plot/core`.
- The iPhone app no longer has to match the website's layout or custom controls. Web
  stays web.
- On iPhone, navigation and controls are the system's: native tabs, headers, search,
  sheets, alerts, menus, SF Symbols, Dynamic Type.
- Plot's identity stays: the lowercase plot wordmark, the app icon, poster-led content,
  and the brand color on primary actions. Plot content (posters, lists, title pages,
  share cards) stays distinct. Stop redrawing Apple chrome.
- Still shared and still mandatory: DOM-free logic, rules, data and wording live in
  `@plot/core`; a core module is never hand-ported into `apps/mobile/lib`; copy comes
  from `packages/core/copy`; analytics events fire from core.
- Until the migration lands, do not build or polish custom iPhone tab bars, headers,
  sheets, alerts or menus, and do not port a web layout to iPhone. Mobile Figma frames
  are content guides only where they draw custom chrome.

## Consequences

- The iPhone app gets smaller in steps, with no rewrite. The order is in
  `docs/ops/iphone-system-ui-plan.md`.
- A layout difference between the apps is no longer a bug. A missing behavior, rule or
  string still is.
- Some design rules become web rules: "buttons never full-width", the pop-up header
  shape, where Customize sits. `docs/design/shared-design-system.md` says which.
- System bars, sheets and alerts use Apple's materials, so a Premium theme and the warm
  dark palette reach them only through the tint color. That is a small visible change
  for Premium theme users on iPhone.
- System text is plain text, so an alert or header title says "Plot". The lowercase mark
  is only for the drawn wordmark.
- These do not change: payments link out to the web and only on the US storefront; typed
  search is 5 a day free on iPhone, counted on the server; write buttons are hidden on
  read-only media; the app is iPhone only.

## Rejected

- **A SwiftUI rewrite.** Not unless Expo is proven unreliable. A code review on 22 Dec
  2026 found no evidence in the repo that it is, and the one failed store build that
  month (#2010) came from Plot's own Swift module, not from Expo.
- **Keeping "mobile copies web".** It is the rule that produced the second UI.
- **A system-looking app with no Plot identity.** System UI is for navigation and
  controls. It does not replace the wordmark or make the content generic.

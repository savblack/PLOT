# @plot/ui

Shared visual components for `apps/web` and `apps/mobile`. Unlike `@plot/core` (platform-agnostic logic), these components render differently per platform — web is CSS/DOM, mobile is React Native — but live in one place so there's a single owned source of truth and a single Storybook entry per component.

## Adding a component

1. Web variant: `ComponentName.jsx` (+ co-located `.css` if needed), imported by `apps/web` as `@plot/ui/ComponentName.jsx` (explicit extension — Vite doesn't do platform-suffix resolution).
2. Native variant: `ComponentName.native.tsx`, imported by `apps/mobile` as `@plot/ui/ComponentName` (no extension). This requires an explicit entry in `package.json`'s `exports` map — `"./ComponentName": "./ComponentName.native.tsx"` — because `tsc`/Metro don't strip a `.native` suffix through a wildcard export the way relative imports do.
3. Keep components decoupled from app-specific context (no importing an app's `ThemeContext`, router, etc.) — accept colors/callbacks as props instead, so the component doesn't create a dependency from this package back into either app.

## Components

- `PlotLoader` — wordmark loader. Web only: an inline `<span>` (CSS-animated) inside a button that is working on what was just pressed. It never stands in for a page or section that is loading; neither app draws a loading screen (see "No loading screens" in `docs/design/shared-design-system.md`). The native variant was removed with the iPhone app's loading screens on 1 Jan 2027.

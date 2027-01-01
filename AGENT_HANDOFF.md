# Handoff: move the iPhone app to Expo SDK 58

Status: paused (Claude, bb thread thr_htbged7tdn). Last updated 2027-01-01 18:50 AEDT.

## In everyday words

The iPhone app is built on a toolkit called Expo. It was one major version
behind (57). This branch moves it to the current one (58), which also brings a
newer React Native (the layer under the app). Nothing reaches users until a
release is built from it. Savannah asked for this on 2027-01-01.

## Goal

`apps/mobile` on Expo SDK 58 (58.1.5, React Native 0.88.2, React 19.3.0), with
typecheck, lint and a local Release build passing.

## Branch and worktree

- Branch `agent/2027-01-01-expo-sdk-58`, from `origin/main` at `bb0449fdc`.
- Worktree: the bb thread's own
  (`~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_htbged7tdn-1/PLOT`).

## Done

- `npx expo install expo@^58.0.0 --fix`: every Expo-managed package on its SDK
  58 version. `pnpm run mobile:deps` passes.
- Removed the `decode-uri-component` override and patch (root `package.json`,
  `pnpm-workspace.yaml`, `patches/`). expo-router 58 no longer depends on
  query-string, so nothing installs that package and pnpm refuses an unused patch.
- Four indirect packages pnpm kept at old versions (`@expo/dom-webview`,
  `react-native-worklets`, `react-native-reanimated`,
  `@react-native/metro-config`) were refreshed by adding them at the SDK 58
  versions and removing the direct entries again. Lockfile only.
- React Native 0.87's stricter types: refs now use `ViewInstance`,
  `ScrollViewInstance`, `TextInputInstance`. `WebView<object>` because
  react-native-webview 14 types its props as `never` otherwise.
- `File.write()` is async in SDK 58: awaited in `lib/shareCalendarFile.ts` and
  `lib/shareDataExport.ts`, so the file is written before it is shared.
- `ios.enableSceneSupport` and `expo-build-properties` removed (SDK 58 has
  scene support built in). Expo added the `expo-web-browser` plugin to `app.json`.
- The Xcode 27.2 pin in `eas.json` removed: SDK 58's default image is Xcode 27.
- Docs and comments that named the old versions updated.

## Checks

- Passed: mobile `tsc --noEmit`, `pnpm run check` (0 lint errors),
  `pnpm run mobile:deps`, `pnpm run test:unit` (one test needs Postgres shared
  memory and only passes outside the agent sandbox).
- `npx expo-doctor`: 19 of 20. The one failure is the deliberate
  `disableHierarchicalLookup` in `metro.config.js`, there before this branch.
- Passed: local Release build for the simulator with Xcode 27.2
  (`expo prebuild --clean`, then `xcodebuild -configuration Release -sdk
  iphonesimulator`, `BUILD SUCCEEDED`, JavaScript bundle included). Built from
  a temporary copy on the LaCie drive because the internal disk had about 2 GB
  free; the copy and its simulator are deleted.
- Seen on screen: the built app installed on an iPhone 17 Pro simulator
  (iOS 27.0), opened to the Create your account screen with the wordmark,
  fonts and the poster wall loaded from the network. No crash in the log.
- Not done: signing in and driving the screens in
  `docs/qa/mobile-device-smoke.md`. A Release build has no Metro debugger to
  press controls through, and the disk had no room for a development build.
  Nothing past the first screen has been seen on SDK 58.

## Next action

Drive the signed-in app on SDK 58 (tabs, a title page, search, a share card,
the calendar and data exports, a trailer, the sign-up check) before merging.
Then delete this file in the last push and mark the pull request ready.

## Approvals

- Given: start the upgrade in a new pull request (Savannah, 2027-01-01).
- Still needed: merge. A store build from this branch is not approved either.

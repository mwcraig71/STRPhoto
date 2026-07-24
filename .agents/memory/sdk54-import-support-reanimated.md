---
name: SDK 54 experimentalImportSupport vs Reanimated
description: Expo SDK 54 Hermes crash fix via metro transform flag, and the Reanimated worklet breakage it causes
---

# Expo SDK 54: experimentalImportSupport crash vs Reanimated worklets

**Rule:** In this project's Expo SDK 54 field app, metro.config.js must keep
`getTransformOptions → { experimentalImportSupport: false, inlineRequires: true }`
(plus `wrapWithReanimatedMetroConfig`), and app code must NOT use
react-native-reanimated components (worklets). Use the legacy `Swipeable` from
react-native-gesture-handler + RN core `Animated` instead (see LogCard/EntryRow).

**Why:** SDK 54 defaults `experimentalImportSupport` to true, which segfaults
Hermes in Expo Go when expo-media-library loads (expo issues #39277/#39597) —
this crashed the app on launch on the user's iPhone. Flipping the flag to false
fixes the crash but breaks Reanimated worklets ("property is not writable",
findHostInstance_DEPRECATED errors); the reanimated metro wrapper alone does not
fix that. Rewriting swipe UI with legacy Swipeable + core Animated resolved both,
confirmed working on device.

**How to apply:** Never remove the metro.config.js transform overrides or
`app.json` `experiments.reactCompiler: false`. When adding new animated/swipe UI,
avoid reanimated imports. Do NOT suggest reinstalling Expo Go — the user's
installed SDK 54 Expo Go is irreplaceable (App Store now serves newer SDK).
After metro config changes, clear caches: `rm -rf artifacts/field-app/node_modules/.cache /tmp/metro-*`.

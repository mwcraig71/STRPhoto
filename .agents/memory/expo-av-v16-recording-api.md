---
name: expo-av v16 recording API change
description: expo-av v16 (Expo SDK 54) changed the Audio.Recording API — old 3-step pattern breaks silently
---

# expo-av v16 Recording API

## Rule
Expo SDK 54 requires `expo-av ~16.0.8`. The old 3-step recording pattern from v15 silently throws "Could not start recording":

```ts
// BROKEN in v16
const recording = new Audio.Recording();
await recording.prepareToRecordAsync(options);
await recording.startAsync();
```

Use the single `createAsync` call instead:

```ts
// CORRECT for v16
const { recording } = await Audio.Recording.createAsync(
  Audio.RecordingOptionsPresets.HIGH_QUALITY
);
```

`stopAndUnloadAsync()` and `getURI()` are unchanged.

**Why:** expo-av 16 consolidated the three-step recording lifecycle into a single factory method. The old constructor path still exists but fails at runtime on Expo SDK 54.

**How to apply:** Any time voice recording is added or touched in the field app, verify `expo-av` is `~16.0.8` in `artifacts/field-app/package.json` and that `Audio.Recording.createAsync()` is used (not `new Audio.Recording()`).

## Also note
After updating expo-av, Metro may crash on first start with `ENOENT: watch …/expo-av_tmp_*/android/…` — the package extracts native code to a temp dir during install that Metro watches then loses. A clean `restart_workflow` always resolves it.

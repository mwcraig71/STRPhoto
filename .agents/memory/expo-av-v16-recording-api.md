---
name: expo-audio migration (replaces expo-av)
description: expo-av is deprecated in Expo SDK 54 — use expo-audio instead; recording API changed significantly
---

# expo-audio Migration (replaces expo-av)

## Rule
`expo-av` is fully deprecated in Expo SDK 54. Use `expo-audio ~1.1.1` instead. `expo-av` will print a console warning and was removed from Expo's recommended packages.

## Recording API change

**Old (expo-av v15/16 — do not use):**
```ts
import { Audio } from "expo-av";
const recording = new Audio.Recording();
await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
await recording.startAsync();
// stop:
await recording.stopAndUnloadAsync();
const uri = recording.getURI();
```

**New (expo-audio v1.1.1):**
```ts
import { useAudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";
// call at hook top level:
const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
// start:
await recorder.prepareToRecordAsync();
recorder.record();           // synchronous
// stop:
await recorder.stop();
const uri = recorder.uri;   // property, not method
```

## AudioMode field names changed
```ts
// OLD (expo-av)
await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
// NEW (expo-audio)
await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
```

## Permissions
```ts
// OLD: Audio.requestPermissionsAsync()
// NEW: requestRecordingPermissionsAsync() — returns { granted, status, ... }
const { granted } = await requestRecordingPermissionsAsync();
```

**Why:** Expo split expo-av into expo-audio and expo-video in SDK 54. The imperative `new Audio.Recording()` pattern was replaced by a hook-based `useAudioRecorder` that owns the recorder lifecycle.

**How to apply:** Any recording code in field-app should use `expo-audio`, not `expo-av`. Check `package.json` — `expo-audio ~1.1.1` in dependencies, `expo-av` should not appear at all.

## Also note
After installing `expo-audio`, Metro may crash on first start with ENOENT on a temp dir — always do a clean `restart_workflow` after package installs for the field app.

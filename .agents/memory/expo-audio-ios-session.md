---
name: expo-audio iOS session order
description: Required call order for expo-audio recording on iOS — setAudioModeAsync must precede prepareToRecordAsync
---

## Rule
On iOS, always call `setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })`
**before** `prepareToRecordAsync()` when starting a recording session.

**Why:** iOS keeps the `AVAudioSession` in playback-only mode by default.
`setAudioModeAsync` switches the category to `AVAudioSessionCategoryPlayAndRecord`.
Without that switch, `prepareToRecordAsync` fails because the session category
doesn't allow recording. The error propagates as a native CodedError and is caught
by the JS try/catch, showing "Could not start recording."

**How to apply:** Every time expo-audio recording is started:
1. `requestRecordingPermissionsAsync()`
2. `setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })`
3. `await recorder.prepareToRecordAsync()`
4. `recorder.record()` — returns void, no await needed

After stop/cancel/error, reset with:
`setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {})`
so normal playback is not blocked.

## Gotcha
`record()` returns `void` in expo-audio v1 — do NOT `await` it.
`prepareToRecordAsync()` returns `Promise<void>` — DO `await` it.

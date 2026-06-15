---
name: expo-audio iOS session order
description: Required call order for expo-audio recording on iOS — setAudioModeAsync must precede prepareToRecordAsync
---

## Rule
Three calls are required in order before `prepareToRecordAsync()` can succeed on iOS:

1. `setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })`
   — switches AVAudioSession **category** to PlayAndRecord
2. `setIsAudioActiveAsync(true)`
   — calls `AVAudioSession.setActive(true)`, which the recorder REQUIRES
3. `await recorder.prepareToRecordAsync()`
   — creates & prepares the AVAudioRecorder against the now-active session
4. `recorder.record()` — returns void, no await needed

**Why:** `setAudioModeAsync` only sets the category; it does NOT activate the session.
`AVAudioRecorder.prepareToRecord()` requires the session to be both in the correct
category AND active. Without `setIsAudioActiveAsync(true)` the native call returns
`false` and expo-audio throws "Audio recording error: Failed to prepare recorder."

**How to tear down:** after stop/cancel/error:
```ts
setIsAudioActiveAsync(false).catch(() => {});
setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});
```
This lets system sounds and music resume normally.

## Mono channel rule (the real "Failed to prepare recorder" cause)
`RecordingPresets.HIGH_QUALITY` requests `numberOfChannels: 2` (stereo). The
iPhone built-in microphone is MONO, so `AVAudioRecorder.prepareToRecord()`
returns `false` and expo-audio throws "Audio recording error: Failed to prepare
recorder" — even with the session correctly activated.

**Fix:** always record voice in mono:
```ts
const opts = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1 };
useAudioRecorder(opts);
```
Mono is also ideal for speech-to-text and halves the upload size.

**Why this was hard to spot:** the error points at `prepareToRecordAsync`, which
makes it look like a session/permission/order problem. Session activation
(`setIsAudioActiveAsync`) is necessary but NOT sufficient — the channel count
must also match the hardware.

## Gotcha
`record()` returns `void` in expo-audio v1 — do NOT `await` it.
`prepareToRecordAsync()` returns `Promise<void>` — DO `await` it.

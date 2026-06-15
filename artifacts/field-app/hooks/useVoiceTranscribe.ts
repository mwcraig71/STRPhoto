import { useCallback, useState } from "react";
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from "expo-audio";
import * as FileSystem from "expo-file-system";

export type VoiceState = "idle" | "requesting" | "recording" | "transcribing" | "error";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that records audio via the device microphone and transcribes it using
 * the server's Whisper endpoint. Appends the transcript to the target field.
 *
 * iOS session flow (order matters):
 *   1. requestRecordingPermissionsAsync — shows OS dialog on first call
 *   2. setAudioModeAsync({ allowsRecording: true }) — sets AVAudioSessionCategoryPlayAndRecord
 *   3. setIsAudioActiveAsync(true) — calls AVAudioSession.setActive(true)
 *   4. prepareToRecordAsync — creates & prepares AVAudioRecorder (needs active session)
 *   5. record() — starts capture (returns void, NOT a Promise)
 */
export function useVoiceTranscribe(onTranscript: (text: string) => void) {
  const [state, setState] = useState<VoiceState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const start = useCallback(async () => {
    setErrorMsg(null);
    setState("requesting");

    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setErrorMsg("Microphone permission denied. Enable it in Settings → Privacy → Microphone.");
        setState("error");
        return;
      }

      // Step 1: switch session category to PlayAndRecord (allows mic input)
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });

      // Step 2: activate the session — AVAudioRecorder.prepareToRecord() needs
      // the session to be *active*, not just configured. Missing this causes
      // "Audio recording error: Failed to prepare recorder".
      await setIsAudioActiveAsync(true);

      // Step 3: create & prepare the AVAudioRecorder against the active session
      await recorder.prepareToRecordAsync();

      // Step 4: start capture — record() is synchronous (returns void)
      recorder.record();
      setState("recording");
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error("[useVoiceTranscribe] start failed:", detail);
      setErrorMsg(`Could not start recording. (${detail})`);
      setState("error");
      setIsAudioActiveAsync(false).catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    setState("transcribing");

    try {
      await recorder.stop();

      // Deactivate session so other audio (system sounds, music) can resume.
      await setIsAudioActiveAsync(false).catch(() => {});
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});

      const uri = recorder.uri;
      if (!uri) throw new Error("No audio file produced.");

      const audio = await FileSystem.readAsStringAsync(uri, {
        encoding: "base64",
      });

      const res = await fetch(`${BASE}/api/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio }),
      });

      if (!res.ok) throw new Error(`Server error ${res.status}`);

      const data = (await res.json()) as { transcript?: string };
      const transcript = data.transcript?.trim() ?? "";
      if (transcript) onTranscript(transcript);

      setState("idle");
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error("[useVoiceTranscribe] stop/transcribe failed:", detail);
      setErrorMsg(`Transcription failed — ${detail}`);
      setState("error");
    }
  }, [recorder, onTranscript]);

  const cancel = useCallback(async () => {
    try {
      await recorder.stop();
    } catch {}
    setIsAudioActiveAsync(false).catch(() => {});
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});
    setState("idle");
    setErrorMsg(null);
  }, [recorder]);

  return {
    state,
    errorMsg,
    isIdle: state === "idle" || state === "error",
    isRecording: state === "recording",
    isTranscribing: state === "transcribing",
    start,
    stop,
    cancel,
  };
}

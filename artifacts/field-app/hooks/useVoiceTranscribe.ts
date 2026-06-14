import { useCallback, useState } from "react";
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import * as FileSystem from "expo-file-system";

export type VoiceState = "idle" | "requesting" | "recording" | "transcribing" | "error";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that records audio via the device microphone and transcribes it using
 * the server's Whisper endpoint. Appends the transcript to the target field.
 *
 * Uses expo-audio (replaces the deprecated expo-av).
 *
 * Usage:
 *   const voice = useVoiceTranscribe((text) => setDescription((d) => d ? d + " " + text : text));
 *   <Button onPress={voice.state === "recording" ? voice.stop : voice.start} />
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
        setErrorMsg("Microphone permission denied.");
        setState("error");
        return;
      }

      // prepareToRecordAsync configures the iOS audio session internally —
      // do NOT call setAudioModeAsync before it; that causes a double-configure
      // which makes the session setup fail on device.
      await recorder.prepareToRecordAsync();

      // record() is synchronous (returns void); no await needed.
      recorder.record();
      setState("recording");
    } catch (err) {
      setErrorMsg("Could not start recording.");
      setState("error");
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    setState("transcribing");

    try {
      await recorder.stop();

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
      setErrorMsg("Transcription failed — please try again.");
      setState("error");
    }
  }, [recorder, onTranscript]);

  const cancel = useCallback(async () => {
    try {
      await recorder.stop();
    } catch {}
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

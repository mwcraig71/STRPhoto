import { useCallback, useRef, useState } from "react";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";

export type VoiceState = "idle" | "requesting" | "recording" | "transcribing" | "error";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that records audio via the device microphone and transcribes it using
 * the server's Whisper endpoint. Appends the transcript to the target field.
 *
 * Uses the expo-av v16 API: Audio.Recording.createAsync() replaces the
 * three-step new/prepare/start pattern from v15.
 *
 * Usage:
 *   const voice = useVoiceTranscribe((text) => setDescription((d) => d ? d + " " + text : text));
 *   <Button onPress={voice.state === "recording" ? voice.stop : voice.start} />
 */
export function useVoiceTranscribe(onTranscript: (text: string) => void) {
  const [state, setState] = useState<VoiceState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);

  const start = useCallback(async () => {
    setErrorMsg(null);
    setState("requesting");

    try {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== "granted") {
        setErrorMsg("Microphone permission denied.");
        setState("error");
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setState("recording");
    } catch (err) {
      setErrorMsg("Could not start recording.");
      setState("error");
    }
  }, []);

  const stop = useCallback(async () => {
    const recording = recordingRef.current;
    if (!recording) return;

    setState("transcribing");

    try {
      await recording.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      recordingRef.current = null;

      const uri = recording.getURI();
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
  }, [onTranscript]);

  const cancel = useCallback(async () => {
    const recording = recordingRef.current;
    if (recording) {
      try {
        await recording.stopAndUnloadAsync();
      } catch {}
      recordingRef.current = null;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
    setState("idle");
    setErrorMsg(null);
  }, []);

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

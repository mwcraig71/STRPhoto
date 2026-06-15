---
name: System binaries (ffmpeg) missing in deployment
description: Why shell-spawned system tools work in dev but ENOENT in production, and how to avoid the dependency
---

## Rule
Code that shells out to a system binary (e.g. `spawn("ffmpeg", ...)`) can work in
the Replit dev environment but fail with ENOENT in the **autoscale deployment**.
The dev container includes many base tools (ffmpeg, etc.) on PATH via
`replit-runtime-path`, but the deployment image only ships what is declared in
`.replit` `modules = [...]` / `replit.nix`. An empty `replit.nix` + modules that
don't include the binary ⇒ the binary is absent in production.

**Why:** dev and prod have different filesystems/PATHs. "Works on my machine"
(the dev container) is not evidence it works deployed.

**How to apply:**
- Prefer eliminating the system dependency over adding it. For audio, OpenAI's
  transcription API (`gpt-4o-mini-transcribe`) natively accepts wav, mp3,
  mp4/m4a, webm, ogg — so pass the recorded m4a straight through instead of
  ffmpeg-converting to WAV. (See `ensureCompatibleFormat` in the openai audio
  integration lib.)
- **Edit the right package.** Two near-identical OpenAI audio clients exist:
  `lib/integrations/openai_ai_integrations/...` (NOT imported anywhere) and
  `lib/integrations-openai-ai-server/src/audio/client.ts` (the real one — the API
  server imports `@workspace/integrations-openai-ai-server/audio`). api-server
  typecheck passing does NOT prove which file ships; confirm the import path /
  package name before editing.
- If a binary genuinely is required, declare it (nix package / module) so it is
  bundled in the deployment, and verify in production logs — not just dev.

## Symptom signature
Feature works in development, fails only after publish. No matching request even
appears in deployment logs for client-side failures, or the server logs a generic
500 from a `spawn(...).on("error")` handler.

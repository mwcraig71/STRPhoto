---
name: Monorepo-wide node_modules missing / install recovery
description: How to recover when all workflows in the pnpm monorepo fail simultaneously with "vite/esbuild not found" style errors.
---

## Symptom
Every artifact workflow fails at startup with errors like `sh: 1: vite: not found`, `Cannot find package 'esbuild'`, or `Command "expo" not found`. This means `node_modules` was never installed (not a code bug).

## Root cause & fix
A single `pnpm install` in this workspace resolves/links ~1500 packages (react-native, expo, native addons, etc.), which reliably takes longer than a single bash tool call's 120s timeout — the process gets killed mid-link every time, and `added N` resets to a small number, but the on-disk pnpm content-addressable store is preserved and reused (`reused N` stays high across attempts).

**How to apply:** Just re-run `pnpm install` foreground repeatedly (each call bounded by the tool timeout) until it reports `Done in Xs` / exit 0. Do not bother backgrounding it (nohup/setsid/disown) — background processes get reaped when the tool call ends anyway. Each retry makes real incremental progress via the shared store.

## Firewall-blocked packages (CVE)
If install fails with `ERR_PNPM_FETCH_403 ... package-firewall.replit.local ... Forbidden`, this is a real, permanent block (Socket Security Policy blocking a CVE-flagged version), not a transient network issue — do not just retry.

**How to apply:** `curl -sI http://package-firewall.replit.local/npm/<pkg>/-/<pkg>-<version>.tgz` to confirm the 403 and read the `Npm-Notice` header for the reason. Find a newer/patched version that returns 200, bump the dependency (and its peers, e.g. `jspdf-autotable` needs to match the `jspdf` major), then re-run install.

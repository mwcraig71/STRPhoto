/**
 * TEMPORARY crash diagnostics — remove once the Expo Go startup crash is fixed.
 * Phone console.log does not relay to Metro through the Replit proxy, so each
 * checkpoint also fires an HTTP beacon at the API server, which logs every
 * request. Watch the API server logs for `/__trace/...` entries.
 */
import { Platform } from "react-native";

const DOMAIN = process.env.EXPO_PUBLIC_DOMAIN;

export function beacon(tag: string): void {
  try {
    if (Platform.OS === "web") return;
    fetch(`https://${DOMAIN}/api/__trace/${tag}`).catch(() => {});
  } catch {}
}

declare const ErrorUtils:
  | {
      getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    }
  | undefined;

console.log("[trace] 1. JS bundle executing (startupTrace loaded)");
beacon("1-bundle-executing");

if (typeof ErrorUtils !== "undefined" && ErrorUtils?.setGlobalHandler) {
  const prev = ErrorUtils.getGlobalHandler?.();
  ErrorUtils.setGlobalHandler((err: unknown, isFatal?: boolean) => {
    const e = err as { message?: string; stack?: string } | undefined;
    const msg = e?.message ?? String(err);
    console.log(`[trace] GLOBAL JS ERROR${isFatal ? " (FATAL)" : ""}:`, msg);
    if (e?.stack) console.log("[trace] stack:", e.stack);
    beacon(
      `js-error-${isFatal ? "fatal-" : ""}${encodeURIComponent(msg).slice(0, 180)}`,
    );
    prev?.(err, isFatal);
  });
  console.log("[trace] 2. global error handler installed");
  beacon("2-error-handler-installed");
}

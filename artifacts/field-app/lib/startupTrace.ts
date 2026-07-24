/**
 * TEMPORARY crash diagnostics — remove once the Expo Go startup crash is fixed.
 * Streams startup checkpoints and any fatal JS error to the Metro logs so we
 * can see exactly how far the app gets before Expo Go closes.
 */

declare const ErrorUtils:
  | {
      getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    }
  | undefined;

console.log("[trace] 1. JS bundle executing (startupTrace loaded)");

if (typeof ErrorUtils !== "undefined" && ErrorUtils?.setGlobalHandler) {
  const prev = ErrorUtils.getGlobalHandler?.();
  ErrorUtils.setGlobalHandler((err: unknown, isFatal?: boolean) => {
    const e = err as { message?: string; stack?: string } | undefined;
    console.log(
      `[trace] GLOBAL JS ERROR${isFatal ? " (FATAL)" : ""}:`,
      e?.message ?? String(err),
    );
    if (e?.stack) console.log("[trace] stack:", e.stack);
    prev?.(err, isFatal);
  });
  console.log("[trace] 2. global error handler installed");
}

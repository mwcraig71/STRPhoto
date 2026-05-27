import { WifiOff, RefreshCw } from "lucide-react";
import { useNetworkStatus } from "@/lib/use-network-status";
import { usePendingOpsCount } from "@/lib/use-offline-sync";

export default function OfflineBanner() {
  const isOnline = useNetworkStatus();
  const pendingCount = usePendingOpsCount();

  if (isOnline && pendingCount === 0) return null;

  if (!isOnline) {
    return (
      <div className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-amber-500 text-white text-sm font-medium py-2 px-4 shadow-lg">
        <WifiOff className="h-4 w-4 shrink-0" />
        {pendingCount > 0
          ? `Offline — ${pendingCount} change${pendingCount === 1 ? "" : "s"} queued, will sync on reconnect`
          : "Offline — viewing cached data"}
      </div>
    );
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-blue-500 text-white text-sm font-medium py-2 px-4 shadow-lg">
      <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
      Syncing {pendingCount} pending {pendingCount === 1 ? "change" : "changes"}…
    </div>
  );
}

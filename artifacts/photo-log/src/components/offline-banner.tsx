import { WifiOff } from "lucide-react";
import { useNetworkStatus } from "@/lib/use-network-status";

export default function OfflineBanner() {
  const isOnline = useNetworkStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-amber-500 text-white text-sm font-medium py-2 px-4 shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" />
      Offline — viewing cached data. Changes will sync when you reconnect.
    </div>
  );
}

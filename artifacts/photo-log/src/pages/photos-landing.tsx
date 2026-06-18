import { useState, useMemo } from "react";
import { Link, useLocation } from "wouter";
import {
  useListPhotoLogs,
  useCreatePhotoLog,
  getListPhotoLogsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { FolderPlus, Loader2 } from "lucide-react";
import AppNav from "@/components/app-nav";
import { format } from "date-fns";

type PhotoLogSummary = {
  id: number;
  title?: string | null;
  structureId?: string | null;
  state?: string | null;
  date?: string | null;
  team?: string | null;
};

function StructureTile({ structureId, logs }: { structureId: string; logs: PhotoLogSummary[] }) {
  const dates = logs.map((l) => l.date).filter(Boolean).sort() as string[];
  const dateDisplay =
    dates.length === 0 ? "" :
    dates.length === 1 ? format(new Date(dates[0]), "M/d/yy") :
    `${format(new Date(dates[0]), "M/d/yy")} – ${format(new Date(dates[dates.length - 1]), "M/d/yy")}`;
  const teams = [...new Set(logs.map((l) => l.team).filter(Boolean))] as string[];
  const isNoId = structureId.startsWith("__noid_");
  const displayName = isNoId ? `Log #${structureId.slice(7)}` : structureId;
  const href = `/photos/${encodeURIComponent(structureId)}`;
  const logNums = logs.map((l) => `Log #${l.id}`).join(", ");

  return (
    <Link href={href}>
      <div className="flex flex-col rounded-lg border border-border bg-card hover:border-primary/60 hover:shadow-md transition-all w-52 shrink-0 overflow-hidden cursor-pointer p-4 gap-1.5 select-none">
        <span className="font-bold text-sm leading-tight break-all font-mono">{displayName}</span>
        {!isNoId && <span className="text-xs text-muted-foreground font-mono">{logNums}</span>}
        {dateDisplay && <span className="text-xs text-muted-foreground">{dateDisplay}</span>}
        {teams.map((t) => (
          <span key={t} className="text-xs text-muted-foreground">{t}</span>
        ))}
        {logs.length > 1 && (
          <span className="text-xs text-muted-foreground mt-0.5">{logs.length} inspection logs</span>
        )}
      </div>
    </Link>
  );
}

export default function PhotosLanding() {
  const { data: allLogs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newStructureInput, setNewStructureInput] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const stateGroups = useMemo(() => {
    if (!allLogs) return [];
    const stateMap = new Map<string, Map<string, typeof allLogs>>();
    for (const log of allLogs) {
      const stateKey = log.state || "Generic";
      const structKey = log.structureId || `__noid_${log.id}`;
      if (!stateMap.has(stateKey)) stateMap.set(stateKey, new Map());
      const sm = stateMap.get(stateKey)!;
      if (!sm.has(structKey)) sm.set(structKey, []);
      sm.get(structKey)!.push(log);
    }
    for (const sm of stateMap.values()) {
      for (const grp of sm.values()) {
        grp.sort((a, b) => {
          const da = a.date ? new Date(a.date).getTime() : 0;
          const db = b.date ? new Date(b.date).getTime() : 0;
          return da - db;
        });
      }
    }
    const sortedStates = [...stateMap.entries()].sort(([a], [b]) => {
      if (a === "Generic") return -1;
      if (b === "Generic") return 1;
      return a.localeCompare(b);
    });
    return sortedStates.map(([state, sm]) => ({
      state,
      structureGroups: [...sm.entries()].map(([structureId, logs]) => ({ structureId, logs })),
    }));
  }, [allLogs]);

  const handleCreateFolder = () => {
    const sid = newStructureInput.trim();
    setIsCreating(true);
    createLog.mutate(
      {
        data: {
          title: sid ? `${sid} Inspection` : "New Inspection",
          structureId: sid || undefined,
          date: new Date().toISOString().split("T")[0],
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
          setNewFolderOpen(false);
          setIsCreating(false);
          setNewStructureInput("");
          if (sid) navigate(`/photos/${encodeURIComponent(sid)}`);
        },
        onError: () => setIsCreating(false),
      }
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav
        actions={
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setNewFolderOpen(true)}>
            <FolderPlus className="h-4 w-4" /> New Working Folder
          </Button>
        }
      />

      <main className="flex-1 p-6 max-w-[1400px] mx-auto w-full">
        <div className="mb-5">
          <h2 className="text-base font-semibold">Select a structure to start working</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Choose a folder below to manage and assign photos for that structure.
          </p>
        </div>

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {!isLoading && stateGroups.length === 0 && (
          <div className="py-12 text-center text-muted-foreground">
            <p className="text-sm">No photo logs yet.</p>
            <p className="text-sm mt-1">
              <Link href="/" className="text-primary hover:underline">
                Create a log from the Photo Logs page
              </Link>{" "}
              or use "New Working Folder".
            </p>
          </div>
        )}

        <div className="flex flex-col gap-7">
          {stateGroups.map(({ state, structureGroups }) => (
            <div key={state}>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  {state}
                </span>
                <span className="text-xs text-muted-foreground/60">({structureGroups.length})</span>
              </div>
              <div className="flex flex-wrap gap-3">
                {structureGroups.map(({ structureId, logs }) => (
                  <StructureTile key={structureId} structureId={structureId} logs={logs} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </main>

      <Dialog
        open={newFolderOpen}
        onOpenChange={(o) => {
          if (!o) { setNewFolderOpen(false); setNewStructureInput(""); }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New Working Folder</DialogTitle>
            <DialogDescription>Creates a new photo log for this structure.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-1">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-structure-id">Structure ID</Label>
              <Input
                id="new-structure-id"
                placeholder="e.g. 88-2IDP5044"
                value={newStructureInput}
                onChange={(e) => setNewStructureInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !isCreating && handleCreateFolder()}
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Creates a new inspection log and opens it for working.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => { setNewFolderOpen(false); setNewStructureInput(""); }}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button onClick={handleCreateFolder} disabled={isCreating || !newStructureInput.trim()}>
              {isCreating ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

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
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { FolderPlus, Loader2, X, Search, ChevronRight, Images } from "lucide-react";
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

export default function PhotosLanding() {
  const { data: allLogs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newStructureInput, setNewStructureInput] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // ── Filters ──────────────────────────────────────────────────────────────────
  const [searchBridge, setSearchBridge] = useState("");
  const [filterState, setFilterState] = useState("__all__");
  const [filterTeam, setFilterTeam] = useState("__all__");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  // ── Multi-select ─────────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggleSelect = (structureId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(structureId)) next.delete(structureId);
      else next.add(structureId);
      return next;
    });
  };

  // ── Derived filter options ────────────────────────────────────────────────────
  const allStates = useMemo(
    () => [...new Set((allLogs ?? []).map((l) => l.state).filter(Boolean))].sort() as string[],
    [allLogs]
  );
  const allTeams = useMemo(
    () => [...new Set((allLogs ?? []).map((l) => l.team).filter(Boolean))].sort() as string[],
    [allLogs]
  );

  const hasActiveFilter = !!(
    searchBridge ||
    filterState !== "__all__" ||
    filterTeam !== "__all__" ||
    filterDateFrom ||
    filterDateTo
  );

  const clearFilters = () => {
    setSearchBridge("");
    setFilterState("__all__");
    setFilterTeam("__all__");
    setFilterDateFrom("");
    setFilterDateTo("");
  };

  // ── Group logs by state → structureId ────────────────────────────────────────
  const stateGroups = useMemo(() => {
    if (!allLogs) return [];
    const stateMap = new Map<string, Map<string, PhotoLogSummary[]>>();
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
    const sorted = [...stateMap.entries()].sort(([a], [b]) => {
      if (a === "Generic") return 1;
      if (b === "Generic") return -1;
      return a.localeCompare(b);
    });
    return sorted.map(([state, sm]) => ({
      state,
      structureGroups: [...sm.entries()].map(([structureId, logs]) => ({ structureId, logs })),
    }));
  }, [allLogs]);

  // ── Apply filters ─────────────────────────────────────────────────────────────
  const filteredGroups = useMemo(() => {
    if (!hasActiveFilter) return stateGroups;
    return stateGroups
      .filter(({ state }) => filterState === "__all__" || state === filterState)
      .map(({ state, structureGroups }) => ({
        state,
        structureGroups: structureGroups.filter(({ structureId, logs }) => {
          if (searchBridge) {
            const isNoId = structureId.startsWith("__noid_");
            const name = isNoId ? `Log #${structureId.slice(7)}` : structureId;
            if (!name.toLowerCase().includes(searchBridge.toLowerCase())) return false;
          }
          if (filterTeam !== "__all__" && !logs.some((l) => l.team === filterTeam)) return false;
          if (filterDateFrom || filterDateTo) {
            const dates = logs.map((l) => l.date).filter(Boolean) as string[];
            if (dates.length === 0) return false;
            const from = filterDateFrom ? new Date(filterDateFrom) : null;
            const to = filterDateTo ? new Date(filterDateTo) : null;
            const hasMatch = dates.some((d) => {
              const dt = new Date(d + "T00:00:00");
              if (from && dt < from) return false;
              if (to && dt > to) return false;
              return true;
            });
            if (!hasMatch) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.structureGroups.length > 0);
  }, [stateGroups, searchBridge, filterState, filterTeam, filterDateFrom, filterDateTo, hasActiveFilter]);

  // ── Create folder ─────────────────────────────────────────────────────────────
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

      <main className="flex-1 p-4 sm:p-6 max-w-[1400px] mx-auto w-full flex flex-col gap-4">

        {/* ── Filter bar ──────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2 p-3 bg-muted/30 border border-border rounded-lg">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Bridge #"
              value={searchBridge}
              onChange={(e) => setSearchBridge(e.target.value)}
              className="h-8 pl-8 w-32 text-sm"
            />
          </div>
          <Select value={filterState} onValueChange={setFilterState}>
            <SelectTrigger className="h-8 w-36 text-sm">
              <SelectValue placeholder="Template" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All templates</SelectItem>
              {allStates.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterTeam} onValueChange={setFilterTeam}>
            <SelectTrigger className="h-8 w-36 text-sm">
              <SelectValue placeholder="Inspector" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All inspectors</SelectItem>
              {allTeams.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="h-8 w-36 text-sm"
              title="From date"
            />
            <span className="text-xs text-muted-foreground">–</span>
            <Input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="h-8 w-36 text-sm"
              title="To date"
            />
          </div>
          {hasActiveFilter && (
            <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={clearFilters}>
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        {/* ── Multi-select action bar ──────────────────────────────────────────── */}
        {selected.size >= 2 && (
          <div className="flex items-center gap-3 px-3 py-2 bg-primary/5 border border-primary/20 rounded-lg">
            <span className="text-sm font-medium text-primary">{selected.size} structures selected</span>
            <Button
              size="sm" variant="outline" className="h-7 gap-1.5 text-xs"
              onClick={() => {
                const ids = [...selected];
                navigate(`/photos/${encodeURIComponent(ids[0])}`);
              }}
            >
              <Images className="h-3.5 w-3.5" /> View first selected
            </Button>
            <button
              className="text-xs text-muted-foreground hover:text-foreground ml-auto transition-colors"
              onClick={() => setSelected(new Set())}
            >
              Deselect all
            </button>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {!isLoading && filteredGroups.length === 0 && (
          <div className="py-12 text-center text-muted-foreground">
            {hasActiveFilter ? (
              <p className="text-sm">No structures match the current filters.</p>
            ) : (
              <>
                <p className="text-sm">No photo logs yet.</p>
                <p className="text-sm mt-1">
                  <Link href="/" className="text-primary hover:underline">
                    Create a log from the Photo Logs page
                  </Link>{" "}
                  or use "New Working Folder".
                </p>
              </>
            )}
          </div>
        )}

        {/* ── Structure list grouped by template ──────────────────────────────── */}
        <div className="flex flex-col gap-5">
          {filteredGroups.map(({ state, structureGroups }) => (
            <div key={state}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{state}</span>
                <span className="text-xs text-muted-foreground/50">({structureGroups.length})</span>
              </div>
              <div className="rounded-lg border border-border overflow-hidden">
                {structureGroups.map(({ structureId, logs }, idx) => {
                  const isNoId = structureId.startsWith("__noid_");
                  const displayName = isNoId ? `Log #${structureId.slice(7)}` : structureId;
                  const href = `/photos/${encodeURIComponent(structureId)}`;
                  const dates = logs.map((l) => l.date).filter(Boolean).sort() as string[];
                  const dateDisplay =
                    dates.length === 0 ? "" :
                    dates.length === 1 ? format(new Date(dates[0] + "T00:00:00"), "M/d/yy") :
                    `${format(new Date(dates[0] + "T00:00:00"), "M/d/yy")} – ${format(new Date(dates[dates.length - 1] + "T00:00:00"), "M/d/yy")}`;
                  const teams = [...new Set(logs.map((l) => l.team).filter(Boolean))] as string[];
                  const logNums = logs.map((l) => `#${l.id}`).join(", ");
                  const isSelected = selected.has(structureId);

                  return (
                    <div
                      key={structureId}
                      className={`flex items-center gap-3 px-3 py-2.5 ${idx > 0 ? "border-t border-border" : ""} ${isSelected ? "bg-primary/5" : "hover:bg-muted/30"} transition-colors`}
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(structureId)}
                        className="shrink-0"
                        aria-label={`Select ${displayName}`}
                      />
                      <Link href={href} className="flex-1 flex items-center gap-4 min-w-0 py-0.5">
                        <span className="font-bold font-mono text-sm w-36 shrink-0 truncate">{displayName}</span>
                        {!isNoId && (
                          <span className="text-xs text-muted-foreground font-mono hidden sm:block w-28 shrink-0 truncate">
                            Log {logNums}
                          </span>
                        )}
                        {dateDisplay && (
                          <span className="text-xs text-muted-foreground w-28 shrink-0">{dateDisplay}</span>
                        )}
                        {teams.length > 0 && (
                          <span className="text-xs text-muted-foreground truncate hidden md:block">{teams.join(", ")}</span>
                        )}
                        {logs.length > 1 && (
                          <Badge variant="secondary" className="text-xs shrink-0 hidden lg:flex ml-auto mr-2">
                            {logs.length} logs
                          </Badge>
                        )}
                      </Link>
                      <Link
                        href={href}
                        className="shrink-0 flex items-center gap-0.5 text-xs text-primary hover:underline"
                      >
                        Open <ChevronRight className="h-3 w-3" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* ── New folder dialog ────────────────────────────────────────────────── */}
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
              <Label htmlFor="new-structure-id">Structure ID (Bridge #)</Label>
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
              {isCreating ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />Creating…</> : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

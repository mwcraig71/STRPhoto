import { useState, useMemo } from "react";
import { Link, useLocation } from "wouter";
import {
  useListPhotoLogs,
  useCreatePhotoLog,
  useUpdatePhotoLog,
  getListPhotoLogsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  FolderPlus, Loader2, X, Search, ChevronRight,
  GitMerge, Unlink, ChevronDown, ChevronUp,
} from "lucide-react";
import AppNav from "@/components/app-nav";
import { format } from "date-fns";

type PhotoLogSummary = {
  id: number;
  title?: string | null;
  structureId?: string | null;
  state?: string | null;
  date?: string | null;
  team?: string | null;
  parentLogId?: number | null;
};

type StructureGroup = {
  structureId: string;
  logs: PhotoLogSummary[];
};

type EnhancedStructureGroup = StructureGroup & {
  isCombinedParent: boolean;
  childGroups: StructureGroup[];
};

function displayName(structureId: string) {
  return structureId.startsWith("__noid_") ? `Log #${structureId.slice(7)}` : structureId;
}

function dateRange(logs: PhotoLogSummary[]) {
  const dates = logs.map((l) => l.date).filter(Boolean).sort() as string[];
  if (dates.length === 0) return "";
  if (dates.length === 1) return format(new Date(dates[0] + "T00:00:00"), "M/d/yy");
  return `${format(new Date(dates[0] + "T00:00:00"), "M/d/yy")} – ${format(new Date(dates[dates.length - 1] + "T00:00:00"), "M/d/yy")}`;
}

function StructureRow({
  sg,
  isSelected,
  onToggle,
  isChild = false,
}: {
  sg: StructureGroup;
  isSelected: boolean;
  onToggle: () => void;
  isChild?: boolean;
}) {
  const name = displayName(sg.structureId);
  const href = `/photos/${encodeURIComponent(sg.structureId)}`;
  const dr = dateRange(sg.logs);
  const teams = [...new Set(sg.logs.map((l) => l.team).filter(Boolean))] as string[];
  const logNums = sg.logs.map((l) => `#${l.id}`).join(", ");
  const isNoId = sg.structureId.startsWith("__noid_");

  return (
    <div
      className={`flex items-center gap-3 px-3 py-2.5 border-t border-border
        ${isChild ? "pl-10 bg-muted/20 border-dashed border-border/60" : ""}
        ${isSelected ? "bg-primary/5" : "hover:bg-muted/30"}
        transition-colors`}
    >
      {!isChild && (
        <Checkbox
          checked={isSelected}
          onCheckedChange={onToggle}
          className="shrink-0"
          aria-label={`Select ${name}`}
        />
      )}
      {isChild && (
        <div className="w-4 h-4 shrink-0 flex items-center justify-center text-muted-foreground/40">
          └
        </div>
      )}
      <Link href={href} className="flex-1 flex items-center gap-4 min-w-0 py-0.5">
        <span className={`font-bold font-mono text-sm w-36 shrink-0 truncate ${isChild ? "text-muted-foreground" : ""}`}>
          {name}
        </span>
        {!isNoId && (
          <span className="text-xs text-muted-foreground font-mono hidden sm:block w-28 shrink-0 truncate">
            Log {logNums}
          </span>
        )}
        {dr && (
          <span className="text-xs text-muted-foreground w-28 shrink-0">{dr}</span>
        )}
        {teams.length > 0 && (
          <span className="text-xs text-muted-foreground truncate hidden md:block">{teams.join(", ")}</span>
        )}
        {sg.logs.length > 1 && !isChild && (
          <Badge variant="secondary" className="text-xs shrink-0 hidden lg:flex ml-auto mr-2">
            {sg.logs.length} logs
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
}

export default function PhotosLanding() {
  const { data: allLogs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const updateLog = useUpdatePhotoLog();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  // ── New folder dialog ─────────────────────────────────────────────────────
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newStructureInput, setNewStructureInput] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // ── Filters ───────────────────────────────────────────────────────────────
  const [searchBridge, setSearchBridge] = useState("");
  const [filterState, setFilterState] = useState("__all__");
  const [filterTeam, setFilterTeam] = useState("__all__");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  // ── Multi-select ──────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggleSelect = (sid: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });

  // ── Combine dialog ────────────────────────────────────────────────────────
  const [combineOpen, setCombineOpen] = useState(false);
  const [combineParentSid, setCombineParentSid] = useState<string | null>(null);
  const [combineCreateNew, setCombineCreateNew] = useState(false);
  const [combineNewBridgeNum, setCombineNewBridgeNum] = useState("");
  const [isCombining, setIsCombining] = useState(false);

  const resetCombineDialog = () => {
    setCombineOpen(false);
    setCombineParentSid(null);
    setCombineCreateNew(false);
    setCombineNewBridgeNum("");
  };

  // ── Expanded combined parents ─────────────────────────────────────────────
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(new Set());
  const toggleCollapse = (sid: string) =>
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });

  // ── Derived filter options ────────────────────────────────────────────────
  const allStates = useMemo(
    () => [...new Set((allLogs ?? []).map((l) => l.state).filter(Boolean))].sort() as string[],
    [allLogs]
  );
  const allTeams = useMemo(
    () => [...new Set((allLogs ?? []).map((l) => l.team).filter(Boolean))].sort() as string[],
    [allLogs]
  );

  const hasActiveFilter = !!(
    searchBridge || filterState !== "__all__" || filterTeam !== "__all__" || filterDateFrom || filterDateTo
  );
  const clearFilters = () => {
    setSearchBridge(""); setFilterState("__all__"); setFilterTeam("__all__");
    setFilterDateFrom(""); setFilterDateTo("");
  };

  // ── Build structure groups grouped by state ───────────────────────────────
  const stateGroups = useMemo(() => {
    if (!allLogs) return [];
    const stateMap = new Map<string, Map<string, PhotoLogSummary[]>>();
    for (const log of allLogs) {
      const sk = log.state || "Generic";
      const structKey = log.structureId || `__noid_${log.id}`;
      if (!stateMap.has(sk)) stateMap.set(sk, new Map());
      const sm = stateMap.get(sk)!;
      if (!sm.has(structKey)) sm.set(structKey, []);
      sm.get(structKey)!.push(log);
    }
    for (const sm of stateMap.values()) {
      for (const grp of sm.values()) {
        grp.sort((a, b) => (a.date ? new Date(a.date).getTime() : 0) - (b.date ? new Date(b.date).getTime() : 0));
      }
    }
    const sorted = [...stateMap.entries()].sort(([a], [b]) => {
      if (a === "Generic") return 1;
      if (b === "Generic") return -1;
      return a.localeCompare(b);
    });
    return sorted.map(([state, sm]) => ({
      state,
      structureGroups: [...sm.entries()].map(([sid, logs]) => ({ structureId: sid, logs })),
    }));
  }, [allLogs]);

  // ── Flat map for lookups ──────────────────────────────────────────────────
  const allStructGroups = useMemo(
    () => stateGroups.flatMap((g) => g.structureGroups),
    [stateGroups]
  );

  // ── Parent-child relationships ────────────────────────────────────────────
  const { childStructureIds, parentSidToChildGroups } = useMemo(() => {
    if (!allLogs) return { childStructureIds: new Set<string>(), parentSidToChildGroups: new Map<string, StructureGroup[]>() };

    // logId → structureId
    const logIdToSid = new Map<number, string>();
    for (const log of allLogs) logIdToSid.set(log.id, log.structureId || `__noid_${log.id}`);

    const childSids = new Set<string>();
    // parentSid → Set of child Sids
    const parentSidToChildSids = new Map<string, Set<string>>();

    for (const log of allLogs) {
      if (log.parentLogId != null) {
        const childSid = log.structureId || `__noid_${log.id}`;
        childSids.add(childSid);
        const parentSid = logIdToSid.get(log.parentLogId);
        if (parentSid) {
          if (!parentSidToChildSids.has(parentSid)) parentSidToChildSids.set(parentSid, new Set());
          parentSidToChildSids.get(parentSid)!.add(childSid);
        }
      }
    }

    const parentSidToChildGroups = new Map<string, StructureGroup[]>();
    for (const [parentSid, childSidsSet] of parentSidToChildSids.entries()) {
      const childGroups = [...childSidsSet]
        .map((sid) => allStructGroups.find((sg) => sg.structureId === sid))
        .filter(Boolean) as StructureGroup[];
      parentSidToChildGroups.set(parentSid, childGroups);
    }

    return { childStructureIds: childSids, parentSidToChildGroups };
  }, [allLogs, allStructGroups]);

  // ── Apply filters and build enhanced display groups ───────────────────────
  const displayGroups = useMemo(() => {
    return stateGroups
      .filter(({ state }) => filterState === "__all__" || state === filterState)
      .map(({ state, structureGroups }) => ({
        state,
        structureGroups: structureGroups
          // hide child structures from top level
          .filter((sg) => !childStructureIds.has(sg.structureId))
          // apply search/team/date filters
          .filter((sg) => {
            if (!hasActiveFilter) return true;
            if (searchBridge) {
              const name = displayName(sg.structureId);
              if (!name.toLowerCase().includes(searchBridge.toLowerCase())) return false;
            }
            if (filterTeam !== "__all__" && !sg.logs.some((l) => l.team === filterTeam)) return false;
            if (filterDateFrom || filterDateTo) {
              const dates = sg.logs.map((l) => l.date).filter(Boolean) as string[];
              if (dates.length === 0) return false;
              const from = filterDateFrom ? new Date(filterDateFrom) : null;
              const to = filterDateTo ? new Date(filterDateTo) : null;
              if (!dates.some((d) => {
                const dt = new Date(d + "T00:00:00");
                if (from && dt < from) return false;
                if (to && dt > to) return false;
                return true;
              })) return false;
            }
            return true;
          })
          .map((sg): EnhancedStructureGroup => ({
            ...sg,
            isCombinedParent: parentSidToChildGroups.has(sg.structureId),
            childGroups: parentSidToChildGroups.get(sg.structureId) ?? [],
          })),
      }))
      .filter((g) => g.structureGroups.length > 0);
  }, [
    stateGroups, childStructureIds, parentSidToChildGroups,
    searchBridge, filterState, filterTeam, filterDateFrom, filterDateTo, hasActiveFilter,
  ]);

  // ── Combine handler ───────────────────────────────────────────────────────
  const handleCombineConfirm = async () => {
    if (selected.size < 2) return;
    if (!combineCreateNew && !combineParentSid) return;
    if (combineCreateNew && !combineNewBridgeNum.trim()) return;

    setIsCombining(true);
    try {
      let parentLogId: number;

      if (combineCreateNew) {
        // Create a brand-new parent log and use it as the root
        const bridgeNum = combineNewBridgeNum.trim();
        // Inherit state from the first selected structure
        const firstGroup = allStructGroups.find((sg) => [...selected][0] === sg.structureId);
        const inheritedState = firstGroup?.logs[0]?.state ?? undefined;
        const newLog = await createLog.mutateAsync({
          data: {
            title: `${bridgeNum} Inspection`,
            structureId: bridgeNum,
            state: inheritedState,
            date: new Date().toISOString().split("T")[0],
          },
        });
        parentLogId = newLog.id!;
        // All selected structures become children of the new parent
        for (const childSid of selected) {
          const childGroup = allStructGroups.find((sg) => sg.structureId === childSid);
          if (!childGroup) continue;
          for (const log of childGroup.logs) {
            await updateLog.mutateAsync({ id: log.id, data: { parentLogId } });
          }
        }
      } else {
        // Promote one of the selected structures as parent
        const parentGroup = allStructGroups.find((sg) => sg.structureId === combineParentSid);
        if (!parentGroup || parentGroup.logs.length === 0) return;
        parentLogId = parentGroup.logs[0].id;
        for (const childSid of selected) {
          if (childSid === combineParentSid) continue;
          const childGroup = allStructGroups.find((sg) => sg.structureId === childSid);
          if (!childGroup) continue;
          for (const log of childGroup.logs) {
            await updateLog.mutateAsync({ id: log.id, data: { parentLogId } });
          }
        }
      }

      await queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
      setSelected(new Set());
      resetCombineDialog();
    } finally {
      setIsCombining(false);
    }
  };

  // ── Detach handler ────────────────────────────────────────────────────────
  const handleDetach = async (childGroup: StructureGroup) => {
    for (const log of childGroup.logs) {
      await updateLog.mutateAsync({ id: log.id, data: { parentLogId: null } });
    }
    await queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
  };

  // ── Create folder ─────────────────────────────────────────────────────────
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

        {/* ── Filter bar ────────────────────────────────────────────────────── */}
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
              {allStates.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterTeam} onValueChange={setFilterTeam}>
            <SelectTrigger className="h-8 w-36 text-sm">
              <SelectValue placeholder="Inspector" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All inspectors</SelectItem>
              {allTeams.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5">
            <Input type="date" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} className="h-8 w-36 text-sm" title="From date" />
            <span className="text-xs text-muted-foreground">–</span>
            <Input type="date" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} className="h-8 w-36 text-sm" title="To date" />
          </div>
          {hasActiveFilter && (
            <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={clearFilters}>
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        {/* ── Multi-select action bar ────────────────────────────────────────── */}
        {selected.size >= 1 && (
          <div className="flex items-center gap-3 px-3 py-2 bg-primary/5 border border-primary/20 rounded-lg">
            <span className="text-sm font-medium text-primary">{selected.size} selected</span>
            {selected.size >= 2 && (
              <Button
                size="sm" variant="outline" className="h-7 gap-1.5 text-xs"
                onClick={() => {
                  setCombineParentSid([...selected][0]);
                  setCombineOpen(true);
                }}
              >
                <GitMerge className="h-3.5 w-3.5" /> Combine into group
              </Button>
            )}
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors ml-auto"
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

        {!isLoading && displayGroups.length === 0 && (
          <div className="py-12 text-center text-muted-foreground">
            {hasActiveFilter ? (
              <p className="text-sm">No structures match the current filters.</p>
            ) : (
              <>
                <p className="text-sm">No photo logs yet.</p>
                <p className="text-sm mt-1">
                  <Link href="/" className="text-primary hover:underline">Create a log from the Photo Logs page</Link>{" "}
                  or use "New Working Folder".
                </p>
              </>
            )}
          </div>
        )}

        {/* ── Structure list ─────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-5">
          {displayGroups.map(({ state, structureGroups }) => (
            <div key={state}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{state}</span>
                <span className="text-xs text-muted-foreground/50">({structureGroups.length})</span>
              </div>
              <div className="rounded-lg border border-border overflow-hidden">
                {structureGroups.map((sg, idx) => {
                  const isCombined = sg.isCombinedParent;
                  const isCollapsed = collapsedParents.has(sg.structureId);
                  const isSelected = selected.has(sg.structureId);

                  return (
                    <div key={sg.structureId}>
                      {/* ── Parent / normal row ───────────────────────────── */}
                      <div
                        className={`flex items-center gap-3 px-3 py-2.5
                          ${idx > 0 ? "border-t border-border" : ""}
                          ${isCombined ? "bg-amber-50/40 dark:bg-amber-950/20" : ""}
                          ${isSelected ? "bg-primary/5" : !isCombined ? "hover:bg-muted/30" : "hover:bg-amber-50/60 dark:hover:bg-amber-950/30"}
                          transition-colors`}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelect(sg.structureId)}
                          className="shrink-0"
                          aria-label={`Select ${displayName(sg.structureId)}`}
                        />

                        <Link href={`/photos/${encodeURIComponent(sg.structureId)}`} className="flex-1 flex items-center gap-4 min-w-0 py-0.5">
                          <span className="font-bold font-mono text-sm w-36 shrink-0 truncate">
                            {displayName(sg.structureId)}
                          </span>
                          {!sg.structureId.startsWith("__noid_") && (
                            <span className="text-xs text-muted-foreground font-mono hidden sm:block w-28 shrink-0 truncate">
                              Log {sg.logs.map((l) => `#${l.id}`).join(", ")}
                            </span>
                          )}
                          {dateRange(sg.logs) && (
                            <span className="text-xs text-muted-foreground w-28 shrink-0">{dateRange(sg.logs)}</span>
                          )}
                          {[...new Set(sg.logs.map((l) => l.team).filter(Boolean))].length > 0 && (
                            <span className="text-xs text-muted-foreground truncate hidden md:block">
                              {[...new Set(sg.logs.map((l) => l.team).filter(Boolean))].join(", ")}
                            </span>
                          )}
                          {isCombined && (
                            <Badge className="text-xs shrink-0 ml-auto mr-2 bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700 hidden sm:flex">
                              Combined · {sg.childGroups.length}
                            </Badge>
                          )}
                        </Link>

                        <div className="flex items-center gap-1 shrink-0">
                          {isCombined && (
                            <button
                              onClick={() => toggleCollapse(sg.structureId)}
                              className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                              title={isCollapsed ? "Show members" : "Hide members"}
                            >
                              {isCollapsed
                                ? <ChevronDown className="h-3.5 w-3.5" />
                                : <ChevronUp className="h-3.5 w-3.5" />}
                            </button>
                          )}
                          <Link
                            href={`/photos/${encodeURIComponent(sg.structureId)}`}
                            className="flex items-center gap-0.5 text-xs text-primary hover:underline"
                          >
                            Open <ChevronRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </div>

                      {/* ── Child rows (shown when parent is not collapsed) ── */}
                      {isCombined && !isCollapsed && sg.childGroups.map((child) => {
                        const childName = displayName(child.structureId);
                        const childHref = `/photos/${encodeURIComponent(child.structureId)}`;
                        const childDr = dateRange(child.logs);
                        const childTeams = [...new Set(child.logs.map((l) => l.team).filter(Boolean))] as string[];

                        return (
                          <div
                            key={child.structureId}
                            className="flex items-center gap-3 border-t border-dashed border-amber-200/60 dark:border-amber-700/30 bg-amber-50/20 dark:bg-amber-950/10 pl-8 pr-3 py-2 transition-colors hover:bg-amber-50/40 dark:hover:bg-amber-950/20"
                          >
                            <span className="text-muted-foreground/40 shrink-0 text-sm select-none">└</span>
                            <Link href={childHref} className="flex-1 flex items-center gap-4 min-w-0 py-0.5">
                              <span className="font-mono text-sm w-36 shrink-0 truncate text-muted-foreground font-medium">
                                {childName}
                              </span>
                              {!child.structureId.startsWith("__noid_") && (
                                <span className="text-xs text-muted-foreground font-mono hidden sm:block w-28 shrink-0 truncate">
                                  Log {child.logs.map((l) => `#${l.id}`).join(", ")}
                                </span>
                              )}
                              {childDr && <span className="text-xs text-muted-foreground w-28 shrink-0">{childDr}</span>}
                              {childTeams.length > 0 && (
                                <span className="text-xs text-muted-foreground truncate hidden md:block">{childTeams.join(", ")}</span>
                              )}
                            </Link>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => handleDetach(child)}
                                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
                                title="Remove from group"
                              >
                                <Unlink className="h-3 w-3" />
                              </button>
                              <Link href={childHref} className="flex items-center gap-0.5 text-xs text-primary hover:underline">
                                Open <ChevronRight className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* ── Combine dialog ────────────────────────────────────────────────────── */}
      <Dialog
        open={combineOpen}
        onOpenChange={(o) => { if (!o && !isCombining) resetCombineDialog(); }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitMerge className="h-4 w-4" /> Combine into a group
            </DialogTitle>
            <DialogDescription>
              Pick a <strong>primary</strong> structure — the others become linked sub-inspections beneath it.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 py-1">
            {/* ── Create new primary option ─── */}
            <button
              onClick={() => { setCombineCreateNew(true); setCombineParentSid(null); }}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors
                ${combineCreateNew
                  ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                  : "border-dashed border-border hover:border-primary/40 hover:bg-muted/30"}`}
            >
              <div className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors
                ${combineCreateNew ? "border-primary bg-primary" : "border-muted-foreground/40"}`}
              >
                {combineCreateNew && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">Create a new primary structure</div>
                <div className="text-xs text-muted-foreground">All selected become children of a new parent</div>
              </div>
              {combineCreateNew && (
                <Badge variant="outline" className="text-xs shrink-0 border-primary text-primary">Primary</Badge>
              )}
            </button>

            {/* Bridge # input — visible only when "create new" is selected */}
            {combineCreateNew && (
              <div className="pl-7 pr-1">
                <Input
                  placeholder="Bridge # for new primary (e.g. 55230)"
                  value={combineNewBridgeNum}
                  onChange={(e) => setCombineNewBridgeNum(e.target.value)}
                  autoFocus
                  className="h-8 text-sm font-mono"
                />
              </div>
            )}

            {/* Divider */}
            <div className="flex items-center gap-2 my-0.5">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or pick one of these</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            {/* ── Existing structure options ─── */}
            {[...selected].map((sid) => {
              const sg = allStructGroups.find((g) => g.structureId === sid);
              const isParent = !combineCreateNew && combineParentSid === sid;
              const name = displayName(sid);
              const logs = sg?.logs ?? [];

              return (
                <button
                  key={sid}
                  onClick={() => { setCombineParentSid(sid); setCombineCreateNew(false); }}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors
                    ${isParent
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border hover:border-primary/40 hover:bg-muted/30"}`}
                >
                  <div className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors
                    ${isParent ? "border-primary bg-primary" : "border-muted-foreground/40"}`}
                  >
                    {isParent && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-mono font-bold text-sm">{name}</div>
                    <div className="text-xs text-muted-foreground">
                      Log {logs.map((l) => `#${l.id}`).join(", ")}
                      {logs[0]?.team ? ` · ${logs[0].team}` : ""}
                    </div>
                  </div>
                  {isParent && (
                    <Badge variant="outline" className="text-xs shrink-0 border-primary text-primary">Primary</Badge>
                  )}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground">
            The primary keeps its spot in the list. Others are shown indented beneath it and can be detached later.
          </p>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={resetCombineDialog} disabled={isCombining}>
              Cancel
            </Button>
            <Button
              onClick={handleCombineConfirm}
              disabled={
                isCombining ||
                (!combineCreateNew && !combineParentSid) ||
                (combineCreateNew && !combineNewBridgeNum.trim())
              }
            >
              {isCombining
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> Combining…</>
                : "Combine"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── New folder dialog ──────────────────────────────────────────────────── */}
      <Dialog
        open={newFolderOpen}
        onOpenChange={(o) => { if (!o) { setNewFolderOpen(false); setNewStructureInput(""); } }}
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
            <Button variant="outline" onClick={() => { setNewFolderOpen(false); setNewStructureInput(""); }} disabled={isCreating}>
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

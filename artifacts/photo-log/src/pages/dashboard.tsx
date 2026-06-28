import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { Link } from "wouter";
import { useListPhotoLogs, useCreatePhotoLog, useCreatePhotoEntry, useDeletePhotoLog, useUpdatePhotoLog, getListPhotoLogsQueryKey, getListPhotoEntriesQueryKey, getGetPhotoLogQueryKey } from "@workspace/api-client-react";
import type { PhotoEntry, PhotoLog } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { enqueue, makeTempId, makeOpId, isTempId } from "@/lib/offline-queue";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { useTemplates } from "@/lib/use-templates";
import { getTemplateEntries, getTemplateList } from "@/lib/template-store";
import type { NcTemplateEntry } from "@/lib/template-store";
import { applyStationsAhead } from "@/lib/nc-template";
import { exportPhotoLogToXlsx } from "@/lib/photo-log-excel";
import { Trash2, Plus, WifiOff, Archive as ArchiveIcon, ArrowUpDown, Images, RefreshCw, FileDown, Filter, X } from "lucide-react";
import AppNav from "@/components/app-nav";
import { useToast } from "@/hooks/use-toast";

function deriveStateFromTemplateName(name: string): string {
  const match = name.match(/^([A-Z][A-Z0-9]*(?:\s*-\s*NSTM)?)\s*(?:[—\-]|$)/);
  return match ? match[1].trim() : "";
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data: logs, isLoading, isFetching, refetch: refetchLogs } = useListPhotoLogs(undefined, {
    query: { refetchInterval: 30_000 },
  });
  // networkMode "always" so the mutation never pauses on a false-offline
  // signal (navigator.onLine is unreliable inside the preview iframe) — it
  // always fires and resolves/rejects so we can decide how to handle failures.
  const createLog = useCreatePhotoLog({ mutation: { networkMode: "always" } });
  const createEntry = useCreatePhotoEntry();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const deleteLog = useDeletePhotoLog();
  const archiveLog = useUpdatePhotoLog();

  const [sortBy, setSortBy] = useState<"date-asc" | "date-desc" | "state-asc" | "state-desc">("date-asc");
  const [filterTeam, setFilterTeam] = useState("__all__");
  const [filterStructure, setFilterStructure] = useState("__all__");
  const [filterMonth, setFilterMonth] = useState("__all__");

  const teamOptions = useMemo(
    () => [...new Set((logs ?? []).map((l) => l.team ?? "").filter(Boolean))].sort(),
    [logs],
  );
  const structureOptions = useMemo(
    () => [...new Set((logs ?? []).map((l) => l.structureId ?? "").filter(Boolean))].sort(),
    [logs],
  );
  const monthOptions = useMemo(
    () => [...new Set((logs ?? []).filter((l) => l.date).map((l) => l.date!.slice(0, 7)))].sort().reverse(),
    [logs],
  );

  const anyFiltered = filterTeam !== "__all__" || filterStructure !== "__all__" || filterMonth !== "__all__";
  const clearFilters = () => { setFilterTeam("__all__"); setFilterStructure("__all__"); setFilterMonth("__all__"); };

  // ── Bulk export ─────────────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isExporting, setIsExporting] = useState(false);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleLogs.map((l) => l.id)));
    }
  };

  const handleBulkExport = async () => {
    const logsToExport = eligibleLogs.filter((l) => selectedIds.has(l.id));
    if (logsToExport.length === 0) return;
    setIsExporting(true);
    let failed = 0;
    for (const log of logsToExport) {
      try {
        const resp = await fetch(`/api/photo-logs/${log.id}/entries`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const entries = (await resp.json()) as PhotoEntry[];
        const safeTitle = (log.title ?? `log${log.id}`)
          .replace(/[^a-zA-Z0-9\-_]/g, "_")
          .replace(/_+/g, "_")
          .replace(/^_+|_+$/g, "");
        const initials = (log.team ?? "").trim().replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
        const filename = initials ? `${initials}_${safeTitle}` : safeTitle;
        exportPhotoLogToXlsx(log, entries, filename);
      } catch {
        failed++;
        toast({ title: `Failed to export "${log.title ?? log.id}"`, variant: "destructive" });
      }
    }
    setIsExporting(false);
    setSelectedIds(new Set());
    if (!failed) {
      toast({ title: `${logsToExport.length} log${logsToExport.length > 1 ? "s" : ""} exported` });
    }
  };

  // Templates are fetched globally — use the server list if available,
  // otherwise fall back to the localStorage cache.
  const templatesQuery = useTemplates();
  const serverTemplates = templatesQuery.data;

  const [open, setOpen] = useState(false);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [state, setState] = useState("");
  const [stationsAhead, setStationsAhead] = useState("");
  const [templateId, setTemplateId] = useState("__none__");
  const [isCreating, setIsCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Prefer the server list; fall back to the localStorage cache (with built-in
  // defaults) so the dropdown is never empty before server data arrives.
  const templateList: { id: string; name: string }[] =
    serverTemplates && serverTemplates.length > 0 ? serverTemplates : getTemplateList();

  const sortedLogs = useMemo(() => {
    if (!logs) return [];
    let filtered = [...logs];
    if (filterTeam !== "__all__") filtered = filtered.filter((l) => (l.team ?? "") === filterTeam);
    if (filterStructure !== "__all__") filtered = filtered.filter((l) => (l.structureId ?? "") === filterStructure);
    if (filterMonth !== "__all__") filtered = filtered.filter((l) => (l.date ?? "").startsWith(filterMonth));
    switch (sortBy) {
      case "date-desc": return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      case "state-asc": return filtered.sort((a, b) => (a.state ?? "").localeCompare(b.state ?? ""));
      case "state-desc": return filtered.sort((a, b) => (b.state ?? "").localeCompare(a.state ?? ""));
      default: return filtered; // date-asc = server order
    }
  }, [logs, sortBy, filterTeam, filterStructure, filterMonth]);

  const eligibleLogs = useMemo(
    () => sortedLogs.filter((l) => !isTempId(l.id)) as (PhotoLog & { id: number })[],
    [sortedLogs],
  );
  const allSelected = eligibleLogs.length > 0 && eligibleLogs.every((l) => selectedIds.has(l.id));
  const someSelected = eligibleLogs.some((l) => selectedIds.has(l.id));

  const handleArchive = (id: number, title: string) => {
    archiveLog.mutate(
      { id, data: { archived: true } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
          toast({ title: `"${title}" archived`, description: "Find it in the Archive section to restore it." });
        },
        onError: () => toast({ title: "Couldn't archive log", variant: "destructive" }),
      }
    );
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    deleteLog.mutate(
      { id: deleteTarget.id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
          setDeleteTarget(null);
          setIsDeleting(false);
        },
        onError: () => setIsDeleting(false),
      }
    );
  };

  const handleOpenModal = () => {
    // Pull the latest templates and logs so a newly added template (or a log
    // created elsewhere) is reflected — the persisted cache can be stale.
    templatesQuery.refetch();
    refetchLogs();
    setStructureId("");
    setState("");
    setStationsAhead("");
    // Restore last-used template and team.
    const savedTemplateId = localStorage.getItem("newlog:templateId") ?? "__none__";
    const savedTeam = localStorage.getItem("newlog:team") ?? "";
    setTeam(savedTeam);
    setTemplateId(savedTemplateId);
    if (savedTemplateId && savedTemplateId !== "__none__") {
      const tpl = templateList.find((t) => t.id === savedTemplateId);
      if (tpl) setState(deriveStateFromTemplateName(tpl.name));
    }
    setOpen(true);
  };

  const handleTemplateChange = (id: string) => {
    setTemplateId(id);
    if (id && id !== "__none__") {
      const tpl = templateList.find((t) => t.id === id);
      if (tpl) setState(deriveStateFromTemplateName(tpl.name));
    } else {
      setState("");
    }
  };

  const seedEntries = async (logId: number, entries: NcTemplateEntry[]) => {
    for (let i = 0; i < entries.length; i++) {
      const t = entries[i];
      await new Promise<void>((resolve, reject) => {
        createEntry.mutate(
          {
            logId,
            data: {
              sortOrder: i + 1,
              dso: t.sortOrder ?? (i + 1),
              entryType: t.entryType ?? "inventory",
              category: t.category ?? undefined,
              description: t.description ?? undefined,
              looking: t.looking ?? undefined,
              location: t.location ?? undefined,
              fua: t.fua ?? undefined,
              isRequired: t.isRequired ?? undefined,
            },
          },
          { onSuccess: () => resolve(), onError: reject }
        );
      });
    }
  };

  const handleCreate = async () => {
    setIsCreating(true);
    // Persist template and team so the next dialog opens pre-filled.
    localStorage.setItem("newlog:templateId", templateId);
    localStorage.setItem("newlog:team", team);

    const logData = {
      title: structureId
        ? `${state ? state + " - " : ""}${structureId} Inspection`
        : "New Photo Log",
      state: state || undefined,
      structureId: structureId || undefined,
      team: team || undefined,
      date: new Date().toISOString().split("T")[0],
      stationsAhead: stationsAhead || undefined,
    };

    // Resolve template entries: prefer server data snapshot (most current),
    // fall back to localStorage cache for offline scenarios.
    const resolveEntries = (): NcTemplateEntry[] => {
      if (!templateId || templateId === "__none__") return [];
      if (serverTemplates) {
        const tpl = serverTemplates.find((t) => t.id === templateId);
        if (tpl) {
          return (tpl.entries ?? []).map((e) => ({
            category: e.category ?? "",
            description: e.description ?? "",
            looking: e.looking ?? undefined,
            location: e.location ?? undefined,
            sortOrder: e.dso ?? undefined,
            entryType: (e.entryType as "inventory" | "defect") ?? "inventory",
            fua: e.fua ?? undefined,
            isRequired: e.isRequired ?? undefined,
          }));
        }
      }
      return getTemplateEntries(templateId);
    };

    const templateEntries = applyStationsAhead(
      resolveEntries().filter((e) => (e.entryType ?? "inventory") === "inventory"),
      stationsAhead,
    );

    // Offline fallback: queue the create locally and show it immediately with an
    // "offline" badge. Used when there is no network, OR when an online create
    // actually fails (navigator.onLine is unreliable inside the preview iframe).
    const enqueueOffline = async () => {
      const tempId = makeTempId();

      const fakeLog = {
        id: tempId,
        title: logData.title,
        state: state || null,
        structureId: structureId || null,
        team: team || null,
        date: logData.date,
        stationsAhead: stationsAhead || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      queryClient.setQueryData(getListPhotoLogsQueryKey(), (old: any[] | undefined) =>
        [...(old || []), fakeLog]
      );
      queryClient.setQueryData(getGetPhotoLogQueryKey(tempId), fakeLog);

      // Pre-populate template entries into the offline cache so the editor
      // shows rows immediately — the sync will create them on the server later.
      const fakeEntries = templateEntries.map((t, i) => ({
        id: makeTempId(),
        logId: tempId,
        sortOrder: i + 1,
        dso: t.sortOrder ?? (i + 1),
        entryType: t.entryType ?? "inventory",
        category: t.category ?? null,
        description: t.description ?? null,
        looking: t.looking ?? null,
        location: t.location ?? null,
        fua: t.fua ?? null,
        isRequired: t.isRequired ?? null,
        photoNumber: null,
        photoUrl: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      queryClient.setQueryData(getListPhotoEntriesQueryKey(tempId), fakeEntries);

      await enqueue({
        opId: makeOpId(),
        type: "createLog",
        tempId,
        logData,
        templateId: templateId === "__none__" ? "" : templateId,
        templateEntries: templateEntries.length > 0 ? templateEntries : undefined,
        createdAt: Date.now(),
      });
      setOpen(false);
      setIsCreating(false);
      setLocation(`/logs/${tempId}`);
    };

    // Always attempt the server create first — never pre-gate on
    // navigator.onLine (unreliable in the preview iframe). The mutation uses
    // networkMode "always" so it resolves or rejects cleanly.
    try {
      const log = await createLog.mutateAsync({ data: logData });
      try {
        if (templateEntries.length > 0) await seedEntries(log.id, templateEntries);
      } catch {
        // Entry seeding is best-effort — the log itself was created successfully.
      }
      queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
      setOpen(false);
      setIsCreating(false);
      setLocation(`/logs/${log.id}`);
    } catch (err) {
      // A server response (4xx/5xx) throws an ApiError — we ARE online but the
      // request was rejected, so surface it instead of silently queueing a temp
      // log. A network/transport failure throws a TypeError — queue offline.
      if (err && typeof err === "object" && (err as { name?: string }).name === "ApiError") {
        setIsCreating(false);
        toast({
          title: "Couldn't create log",
          description:
            (err as { message?: string }).message ?? "The server rejected the request.",
          variant: "destructive",
        });
        return;
      }
      await enqueueOffline();
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav />

      <main className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full">
        <Button
          onClick={handleOpenModal}
          className="w-full mb-3 gap-2 h-11"
          data-testid="button-create-log"
        >
          <Plus className="h-4 w-4" />
          New Log
        </Button>
      {/* Sort + action controls */}
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="text-sm text-muted-foreground">Sort by</span>
        <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
          <SelectTrigger className="h-8 w-48 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="date-asc">Date (oldest first)</SelectItem>
            <SelectItem value="date-desc">Date (newest first)</SelectItem>
            <SelectItem value="state-asc">Template (A → Z)</SelectItem>
            <SelectItem value="state-desc">Template (Z → A)</SelectItem>
          </SelectContent>
        </Select>
        {someSelected && (
          <Button
            variant="default"
            size="sm"
            className="h-8 gap-1.5"
            disabled={isExporting}
            onClick={handleBulkExport}
          >
            <FileDown className="h-3.5 w-3.5" />
            {isExporting ? "Exporting…" : `Export ${selectedIds.size} selected`}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          className="ml-auto h-8 gap-1.5"
          disabled={isFetching}
          onClick={() => refetchLogs()}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? "Checking…" : "Refresh"}
        </Button>
      </div>

      {/* Filter controls */}
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="text-sm text-muted-foreground">Filter</span>
        <Select value={filterTeam} onValueChange={setFilterTeam}>
          <SelectTrigger className="h-8 w-36 text-sm">
            <SelectValue placeholder="Team" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All teams</SelectItem>
            {teamOptions.map((t) => (
              <SelectItem key={t} value={t}>{t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterStructure} onValueChange={setFilterStructure}>
          <SelectTrigger className="h-8 w-44 text-sm font-mono">
            <SelectValue placeholder="Structure" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All structures</SelectItem>
            {structureOptions.map((s) => (
              <SelectItem key={s} value={s} className="font-mono">{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterMonth} onValueChange={setFilterMonth}>
          <SelectTrigger className="h-8 w-36 text-sm">
            <SelectValue placeholder="Month" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All months</SelectItem>
            {monthOptions.map((m) => (
              <SelectItem key={m} value={m}>
                {format(new Date(m + "-02"), "MMM yyyy")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {anyFiltered && (
          <>
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              title="Clear all filters"
            >
              <X className="h-3.5 w-3.5" /> Clear
            </button>
            <span className="text-xs text-muted-foreground ml-1">
              {sortedLogs.length} of {logs?.length ?? 0} log{logs?.length !== 1 ? "s" : ""}
            </span>
          </>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-3">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all logs"
                    disabled={eligibleLogs.length === 0}
                  />
                </TableHead>
                <TableHead className="w-28">Open</TableHead>
                <TableHead className="w-24">Photos</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Structure ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="w-20 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center h-24">Loading logs...</TableCell>
                </TableRow>
              ) : sortedLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center h-24 text-muted-foreground">
                    No photo logs found. Create one to start.
                  </TableCell>
                </TableRow>
              ) : (
                sortedLogs.map((log) => {
                  const isReal = !isTempId(log.id);
                  const isChecked = isReal && selectedIds.has(log.id as number);
                  return (
                  <TableRow key={log.id} data-testid={`row-log-${log.id}`} data-state={isChecked ? "selected" : undefined}>
                    <TableCell className="pl-3">
                      {isReal && (
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleSelect(log.id as number)}
                          aria-label={`Select ${log.title || "log"}`}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <Link href={`/logs/${log.id}`} className="text-primary hover:underline text-sm font-medium">
                        Open Log
                      </Link>
                    </TableCell>
                    <TableCell>
                      {isReal && (
                        <Link
                          href={`/photos/${encodeURIComponent(log.structureId || `__noid_${log.id}`)}`}
                          className="inline-flex items-center gap-1 text-sm text-primary hover:underline font-medium"
                          title="View & assign photos for this log"
                        >
                          <Images className="h-3.5 w-3.5" />
                          Photos
                        </Link>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {log.title || "Untitled"}
                      {!isReal && (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-600 font-normal">
                          <WifiOff className="h-3 w-3" /> offline
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm">{log.structureId || "-"}</TableCell>
                    <TableCell>{log.date ? format(new Date(log.date + "T00:00:00"), "MMM d, yyyy") : "-"}</TableCell>
                    <TableCell>{log.team || "-"}</TableCell>
                    <TableCell className="text-right">
                      {isReal && (
                        <span className="inline-flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleArchive(log.id, log.title || "Untitled")}
                            className="text-muted-foreground hover:text-amber-600 transition-colors p-1 rounded"
                            title="Archive log"
                            data-testid={`button-archive-${log.id}`}
                          >
                            <ArchiveIcon className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget({ id: log.id as number, title: log.title || "Untitled" })}
                            className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded"
                            title="Delete log"
                            data-testid={`button-delete-${log.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Delete confirmation dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Photo Log?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will permanently delete <span className="font-medium text-foreground">"{deleteTarget?.title}"</span> and all its entries. This cannot be undone.
          </p>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Photo Log</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-5 py-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="template">Template</Label>
              <Select value={templateId} onValueChange={handleTemplateChange}>
                <SelectTrigger id="template" data-testid="select-template">
                  <SelectValue placeholder="Select a template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None — blank log</SelectItem>
                  {templateList.map((t) => (
                    <SelectItem key={t.id} value={t.id} data-testid={`option-template-${t.id}`}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templateId && templateId !== "__none__" && (
                <p className="text-xs text-muted-foreground">
                  Inventory entries will be pre-populated from this template.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="state">State</Label>
              <Input
                id="state"
                placeholder="e.g. NC, TX, SC"
                value={state}
                onChange={(e) => setState(e.target.value.toUpperCase())}
                data-testid="input-state"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stationsAhead">Stations Ahead</Label>
              <Select value={stationsAhead} onValueChange={setStationsAhead}>
                <SelectTrigger id="stationsAhead">
                  <SelectValue placeholder="Select direction" />
                </SelectTrigger>
                <SelectContent>
                  {["North", "East", "South", "West"].map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="structureId">Structure ID</Label>
              <Input
                id="structureId"
                placeholder="e.g. 88-2IDP5044"
                value={structureId}
                onChange={(e) => setStructureId(e.target.value)}
                data-testid="input-structure-id"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="team">Team Member Name</Label>
              <Input
                id="team"
                placeholder="e.g. Smith / Jones"
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                data-testid="input-team"
              />
            </div>

          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isCreating} data-testid="button-cancel">
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={isCreating} data-testid="button-confirm-create">
              {isCreating ? "Creating..." : "Create Log"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </main>
    </div>
  );
}

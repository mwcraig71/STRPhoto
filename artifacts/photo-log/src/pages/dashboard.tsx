import { useState } from "react";
import { useLocation } from "wouter";
import { Link } from "wouter";
import { useListPhotoLogs, useCreatePhotoLog, useCreatePhotoEntry, useDeletePhotoLog, getListPhotoLogsQueryKey, getListPhotoEntriesQueryKey, getGetPhotoLogQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { enqueue, makeTempId, makeOpId, isTempId } from "@/lib/offline-queue";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { useTemplates } from "@/lib/use-templates";
import { getTemplateEntries } from "@/lib/template-store";
import type { NcTemplateEntry } from "@/lib/template-store";
import { Trash2, Plus, WifiOff, ChevronRight } from "lucide-react";
import AppNav from "@/components/app-nav";

function deriveStateFromTemplateName(name: string): string {
  const match = name.match(/^([A-Z][A-Z0-9]*(?:\s*-\s*NSTM)?)\s*(?:[—\-]|$)/);
  return match ? match[1].trim() : "";
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data: logs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const createEntry = useCreatePhotoEntry();
  const queryClient = useQueryClient();

  const deleteLog = useDeletePhotoLog();

  // Templates are fetched globally — use the server list if available,
  // otherwise fall back to the localStorage cache.
  const { data: serverTemplates } = useTemplates();

  const [open, setOpen] = useState(false);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [state, setState] = useState("");
  const [templateId, setTemplateId] = useState("__none__");
  const [isCreating, setIsCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Prefer server list; fall back to localStorage for offline scenarios
  const templateList = serverTemplates ?? [];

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
    setStructureId("");
    setTeam("");
    setState("");
    setTemplateId("__none__");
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

    const logData = {
      title: structureId
        ? `${state ? state + " - " : ""}${structureId} Inspection`
        : "New Photo Log",
      state: state || undefined,
      structureId: structureId || undefined,
      team: team || undefined,
      date: new Date().toISOString().split("T")[0],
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

    if (!navigator.onLine) {
      const tempId = makeTempId();
      const templateEntries = resolveEntries();

      const fakeLog = {
        id: tempId,
        title: logData.title,
        state: state || null,
        structureId: structureId || null,
        team: team || null,
        date: logData.date,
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
      return;
    }

    createLog.mutate(
      { data: logData },
      {
        onSuccess: async (log) => {
          const entries = resolveEntries();
          if (entries.length > 0) await seedEntries(log.id, entries);
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
          setOpen(false);
          setIsCreating(false);
          setLocation(`/logs/${log.id}`);
        },
        onError: () => setIsCreating(false),
      }
    );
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
      {/* ── Mobile card list (hidden on sm+) ─────────────────────────── */}
      <div className="sm:hidden flex flex-col gap-2">
        {isLoading ? (
          <Card><CardContent className="p-4 text-center text-muted-foreground text-sm">Loading logs...</CardContent></Card>
        ) : !logs || logs.length === 0 ? (
          <Card><CardContent className="p-6 text-center text-muted-foreground text-sm">No photo logs found. Create one to start.</CardContent></Card>
        ) : (
          logs.map((log) => (
            <Card key={log.id} className="overflow-hidden" data-testid={`row-log-${log.id}`}>
              <CardContent className="p-0">
                <Link href={`/logs/${log.id}`}>
                  <div className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 active:bg-muted/60 transition-colors cursor-pointer">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm leading-snug">
                        {log.title || "Untitled"}
                        {isTempId(log.id) && (
                          <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-600 font-normal">
                            <WifiOff className="h-3 w-3" /> offline
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-muted-foreground mt-0.5">{log.structureId || "—"}</div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex gap-3">
                        {log.date && <span>{format(new Date(log.date + "T00:00:00"), "MMM d, yyyy")}</span>}
                        {log.team && <span>{log.team}</span>}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </div>
                </Link>
                {!isTempId(log.id) && (
                  <div className="px-4 py-2 border-t bg-muted/10 flex justify-end">
                    <button
                      onClick={() => setDeleteTarget({ id: log.id, title: log.title || "Untitled" })}
                      className="text-muted-foreground hover:text-destructive transition-colors p-1.5 rounded"
                      title="Delete log"
                      data-testid={`button-delete-${log.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* ── Desktop table (hidden on mobile) ─────────────────────────── */}
      <Card className="hidden sm:block">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Open</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Structure ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="w-16 text-right">Delete</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center h-24">Loading logs...</TableCell>
                </TableRow>
              ) : !logs || logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center h-24 text-muted-foreground">
                    No photo logs found. Create one to start.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id} data-testid={`row-log-${log.id}`}>
                    <TableCell>
                      <Link href={`/logs/${log.id}`} className="text-primary hover:underline text-sm font-medium">
                        Open Log
                      </Link>
                    </TableCell>
                    <TableCell className="font-medium">
                      {log.title || "Untitled"}
                      {isTempId(log.id) && (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-600 font-normal">
                          <WifiOff className="h-3 w-3" /> offline
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm">{log.structureId || "-"}</TableCell>
                    <TableCell>{log.date ? format(new Date(log.date + "T00:00:00"), "MMM d, yyyy") : "-"}</TableCell>
                    <TableCell>{log.team || "-"}</TableCell>
                    <TableCell className="text-right">
                      {!isTempId(log.id) && (
                        <button
                          onClick={() => setDeleteTarget({ id: log.id, title: log.title || "Untitled" })}
                          className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded"
                          title="Delete log"
                          data-testid={`button-delete-${log.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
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

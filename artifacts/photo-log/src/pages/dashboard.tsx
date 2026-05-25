import { useState } from "react";
import { useLocation } from "wouter";
import { Link } from "wouter";
import { useListPhotoLogs, useCreatePhotoLog, useCreatePhotoEntry, useDeletePhotoLog, getListPhotoLogsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { getTemplateList, getTemplateEntries } from "@/lib/template-store";
import { Trash2 } from "lucide-react";
import AppNav from "@/components/app-nav";

const STATES = ["Generic", "OK", "TX", "TX - NSTM", "NC", "SC", "OH"];

// Built-in template IDs that auto-match a state name
const BUILTIN_STATE_TEMPLATES = new Set(["NC", "TX", "TX - NSTM"]);

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data: logs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const createEntry = useCreatePhotoEntry();
  const queryClient = useQueryClient();

  const deleteLog = useDeletePhotoLog();

  const [open, setOpen] = useState(false);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [state, setState] = useState("");
  const [templateId, setTemplateId] = useState("__none__");
  const [templates] = useState(() => getTemplateList());
  const [isCreating, setIsCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
    setState("Generic");
    setTemplateId("__none__");
    setOpen(true);
  };

  const handleStateChange = (s: string) => {
    setState(s);
    // Auto-select matching built-in template if one exists
    if (BUILTIN_STATE_TEMPLATES.has(s)) {
      setTemplateId(s);
    } else {
      setTemplateId("__none__");
    }
  };

  const seedEntries = async (logId: number, entries: { category?: string | null; description?: string | null; looking?: string | null; location?: string | null }[]) => {
    for (let i = 0; i < entries.length; i++) {
      const t = entries[i];
      await new Promise<void>((resolve, reject) => {
        createEntry.mutate(
          {
            logId,
            data: {
              sortOrder: i + 1,
              category: t.category ?? undefined,
              description: t.description ?? undefined,
              looking: t.looking ?? undefined,
              location: t.location ?? undefined,
            },
          },
          { onSuccess: () => resolve(), onError: reject }
        );
      });
    }
  };

  const handleCreate = async () => {
    setIsCreating(true);
    createLog.mutate(
      {
        data: {
          title: structureId
            ? `${state && state !== "Generic" ? state + " - " : ""}${structureId} Inspection`
            : "New Photo Log",
          state: state || undefined,
          structureId: structureId || undefined,
          team: team || undefined,
          date: new Date().toISOString().split("T")[0],
        },
      },
      {
        onSuccess: async (log) => {
          if (templateId && templateId !== "__none__") {
            const entries = getTemplateEntries(templateId);
            if (entries.length > 0) await seedEntries(log.id, entries);
          }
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
      <AppNav actions={
        <Button onClick={handleOpenModal} data-testid="button-create-log">
          Create New Log
        </Button>
      } />

      <main className="flex-1 p-6 max-w-5xl mx-auto w-full">
      <Card>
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
                    <TableCell className="font-medium">{log.title || "Untitled"}</TableCell>
                    <TableCell className="font-mono text-sm">{log.structureId || "-"}</TableCell>
                    <TableCell>{log.date ? format(new Date(log.date + "T00:00:00"), "MMM d, yyyy") : "-"}</TableCell>
                    <TableCell>{log.team || "-"}</TableCell>
                    <TableCell className="text-right">
                      <button
                        onClick={() => setDeleteTarget({ id: log.id, title: log.title || "Untitled" })}
                        className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded"
                        title="Delete log"
                        data-testid={`button-delete-${log.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
              <Label htmlFor="state">State</Label>
              <Select value={state} onValueChange={handleStateChange}>
                <SelectTrigger id="state" data-testid="select-state">
                  <SelectValue placeholder="Select a state" />
                </SelectTrigger>
                <SelectContent>
                  {STATES.map((s) => (
                    <SelectItem key={s} value={s} data-testid={`option-state-${s}`}>
                      {s}
                    </SelectItem>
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

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="template">Inventory Template</Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger id="template">
                  <SelectValue placeholder="No template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">No template</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templateId !== "__none__" && (
                <p className="text-xs text-muted-foreground">
                  Inventory entries will be pre-populated from this template.
                </p>
              )}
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

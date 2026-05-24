import { useState } from "react";
import { Link, useLocation } from "wouter";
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
import { NC_TEMPLATE, TX_TEMPLATE, TX_NSTM_TEMPLATE } from "@/lib/nc-template";
import { Images, Trash2 } from "lucide-react";

const STATES = ["Generic", "OK", "TX", "TX - NSTM", "NC", "SC", "OH"];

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
    setOpen(true);
  };

  const seedEntries = async (logId: number, template: typeof NC_TEMPLATE) => {
    for (let i = 0; i < template.length; i++) {
      const t = template[i];
      await new Promise<void>((resolve, reject) => {
        createEntry.mutate(
          {
            logId,
            data: {
              sortOrder: i + 1,
              category: t.category,
              description: t.description,
              looking: t.looking,
              location: t.location,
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
            ? `${state ? state + " - " : ""}${structureId} Inspection`
            : "New Photo Log",
          state: state || undefined,
          structureId: structureId || undefined,
          team: team || undefined,
          date: new Date().toISOString().split("T")[0],
        },
      },
      {
        onSuccess: async (log) => {
          if (state === "NC") await seedEntries(log.id, NC_TEMPLATE);
          if (state === "TX") await seedEntries(log.id, TX_TEMPLATE);
          if (state === "TX - NSTM") await seedEntries(log.id, TX_NSTM_TEMPLATE);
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
    <div className="container mx-auto max-w-5xl py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Photo Logs</h1>
          <p className="text-muted-foreground mt-1">Field inspection tracking</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/photos">
            <Button variant="outline" className="gap-2">
              <Images className="h-4 w-4" />
              Photos Working View
            </Button>
          </Link>
          <Button onClick={handleOpenModal} data-testid="button-create-log">
            Create New Log
          </Button>
        </div>
      </div>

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
                    <TableCell>{log.date ? format(new Date(log.date), "MMM d, yyyy") : "-"}</TableCell>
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
              <Select value={state} onValueChange={setState}>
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

            {state === "NC" && (
              <p className="text-xs text-muted-foreground bg-muted rounded px-3 py-2">
                NC logs are pre-populated with the standard NCDOT bridge photo template.
              </p>
            )}
            {state === "TX" && (
              <p className="text-xs text-muted-foreground bg-muted rounded px-3 py-2">
                TX logs are pre-populated with standard Texas bridge inspection rows: Roadway, Load Posting Signs, Elevation, Superstructure Underside, Under View, Upstream, and Downstream.
              </p>
            )}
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
    </div>
  );
}

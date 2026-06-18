import { useState, useMemo } from "react";
import { Link } from "wouter";
import { useListPhotoLogs, useUpdatePhotoLog, useDeletePhotoLog, getListPhotoLogsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { ArchiveRestore, Trash2, ArrowUpDown } from "lucide-react";
import AppNav from "@/components/app-nav";
import { useToast } from "@/hooks/use-toast";

export default function ArchivePage() {
  const { data: logs, isLoading } = useListPhotoLogs({ archived: true });
  const unarchiveLog = useUpdatePhotoLog();
  const deleteLog = useDeletePhotoLog();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [sortBy, setSortBy] = useState<"date-asc" | "date-desc" | "state-asc" | "state-desc">("date-asc");
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const sortedLogs = useMemo(() => {
    if (!logs) return [];
    const copy = [...logs];
    switch (sortBy) {
      case "date-desc": return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      case "state-asc": return copy.sort((a, b) => (a.state ?? "").localeCompare(b.state ?? ""));
      case "state-desc": return copy.sort((a, b) => (b.state ?? "").localeCompare(a.state ?? ""));
      default: return copy;
    }
  }, [logs, sortBy]);

  const handleUnarchive = (id: number, title: string) => {
    unarchiveLog.mutate(
      { id, data: { archived: false } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
          toast({ title: `"${title}" restored`, description: "The log is back in Photo Logs." });
        },
        onError: () => toast({ title: "Couldn't restore log", variant: "destructive" }),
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

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav />

      <main className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full">
        <div className="mb-4">
          <h1 className="text-xl font-semibold">Archived Logs</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Logs removed from the main Photo Logs view. Restore a log to make it active again.
          </p>
        </div>

        <div className="flex items-center gap-2 mb-2">
          <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span className="text-sm text-muted-foreground">Sort by</span>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
            <SelectTrigger className="h-8 w-52 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date-asc">Date (oldest first)</SelectItem>
              <SelectItem value="date-desc">Date (newest first)</SelectItem>
              <SelectItem value="state-asc">Template (A → Z)</SelectItem>
              <SelectItem value="state-desc">Template (Z → A)</SelectItem>
            </SelectContent>
          </Select>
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
                  <TableHead className="w-20 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center h-24">Loading archived logs…</TableCell>
                  </TableRow>
                ) : sortedLogs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center h-24 text-muted-foreground">
                      No archived logs.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedLogs.map((log) => (
                    <TableRow key={log.id}>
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
                        <span className="inline-flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleUnarchive(log.id, log.title || "Untitled")}
                            className="text-muted-foreground hover:text-primary transition-colors p-1 rounded"
                            title="Restore log"
                          >
                            <ArchiveRestore className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget({ id: log.id, title: log.title || "Untitled" })}
                            className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded"
                            title="Permanently delete log"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Permanently Delete?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will permanently delete <span className="font-medium text-foreground">"{deleteTarget?.title}"</span> and all its entries. This cannot be undone.
          </p>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting…" : "Delete Forever"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

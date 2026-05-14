import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useListPhotoLogs, useCreatePhotoLog, useCreatePhotoEntry, getListPhotoLogsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { NC_TEMPLATE } from "@/lib/nc-template";
import { Images } from "lucide-react";

const STATES = ["OK", "TX", "NC", "SC", "OH"];

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data: logs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const createEntry = useCreatePhotoEntry();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [state, setState] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const handleOpenModal = () => {
    setStructureId("");
    setTeam("");
    setState("");
    setOpen(true);
  };

  const seedNcEntries = async (logId: number) => {
    for (let i = 0; i < NC_TEMPLATE.length; i++) {
      const t = NC_TEMPLATE[i];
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
          if (state === "NC") {
            await seedNcEntries(log.id);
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
                <TableHead>Title</TableHead>
                <TableHead>Structure ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24">Loading logs...</TableCell>
                </TableRow>
              ) : !logs || logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24 text-muted-foreground">
                    No photo logs found. Create one to start.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id} data-testid={`row-log-${log.id}`}>
                    <TableCell className="font-medium">{log.title || "Untitled"}</TableCell>
                    <TableCell className="font-mono text-sm">{log.structureId || "-"}</TableCell>
                    <TableCell>{log.date ? format(new Date(log.date), "MMM d, yyyy") : "-"}</TableCell>
                    <TableCell>{log.team || "-"}</TableCell>
                    <TableCell className="text-right">
                      <Link href={`/logs/${log.id}`} className="text-primary hover:underline text-sm font-medium">
                        Open Log
                      </Link>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Photo Log</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-5 py-2">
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

            {state === "NC" && (
              <p className="text-xs text-muted-foreground bg-muted rounded px-3 py-2">
                NC logs are pre-populated with the standard NCDOT bridge photo template.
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

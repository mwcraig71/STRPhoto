import { useState, useRef } from "react";
import { Link } from "wouter";
import {
  useListStructureIds,
  useListPhotoLogsByStructure,
  useListPhotoEntries,
  useUpdatePhotoEntry,
  getListPhotoEntriesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, ImageIcon, ExternalLink, Loader2 } from "lucide-react";
import { format } from "date-fns";

// ── Photo thumbnail cell ─────────────────────────────────────────────────────
function PhotoCell({ entry, logId }: { entry: any; logId: number }) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const urlRes = await fetch("/api/storage/uploads/request-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
      });
      if (!urlRes.ok) throw new Error("Failed to get upload URL");
      const { uploadURL, objectPath } = await urlRes.json();

      const uploadRes = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");

      updateEntry.mutate(
        { logId, id: entry.id, data: { photoUrl: objectPath } },
        { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }) }
      );
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const imgSrc = entry.photoUrl ? `/api/storage${entry.photoUrl}` : null;

  return (
    <div
      className="relative w-16 h-16 flex items-center justify-center rounded border border-dashed border-border cursor-pointer hover:border-primary/60 hover:bg-muted/30 transition-colors group"
      onClick={() => !uploading && inputRef.current?.click()}
      title="Click to upload photo"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      {uploading ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : imgSrc ? (
        <>
          <img
            src={imgSrc}
            alt={entry.description || "photo"}
            className="w-full h-full object-cover rounded"
          />
          <div className="absolute inset-0 bg-black/40 rounded opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Upload className="h-4 w-4 text-white" />
          </div>
        </>
      ) : (
        <ImageIcon className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
      )}
    </div>
  );
}

// ── Entries for one log ───────────────────────────────────────────────────────
function LogEntries({ log, showLogColumn }: { log: any; showLogColumn: boolean }) {
  const { data: entries, isLoading } = useListPhotoEntries(log.id, {
    query: { enabled: true, queryKey: getListPhotoEntriesQueryKey(log.id) },
  });

  if (isLoading) {
    return (
      <TableRow>
        <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
          Loading entries for {log.title}…
        </TableCell>
      </TableRow>
    );
  }
  if (!entries || entries.length === 0) {
    return (
      <TableRow>
        <TableCell colSpan={7} className="text-center py-3 text-muted-foreground italic text-sm">
          No entries in {log.title}
        </TableCell>
      </TableRow>
    );
  }

  return (
    <>
      {/* Log header row */}
      <TableRow className="bg-primary/5 hover:bg-primary/5 pointer-events-none select-none">
        <TableCell colSpan={7} className="py-1.5 px-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-widest text-primary/70">
              {log.title || "Untitled"}
            </span>
            {log.date && (
              <span className="text-xs text-muted-foreground">
                {format(new Date(log.date), "MMM d, yyyy")}
              </span>
            )}
            {log.state && <Badge variant="outline" className="text-xs py-0">{log.state}</Badge>}
            <Link href={`/logs/${log.id}`} className="ml-auto pointer-events-auto flex items-center gap-1 text-xs text-primary hover:underline">
              Open Log <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </TableCell>
      </TableRow>
      {entries.map((entry) => (
        <TableRow key={entry.id} className="hover:bg-muted/30">
          <TableCell className="p-2">
            <PhotoCell entry={entry} logId={log.id} />
          </TableCell>
          <TableCell className="p-2 font-mono text-sm text-muted-foreground w-20">
            {entry.photoNumber || "—"}
          </TableCell>
          <TableCell className="p-2 text-sm font-medium w-32">
            {entry.category || ""}
          </TableCell>
          <TableCell className="p-2 text-sm max-w-xs">
            {entry.description || <span className="text-muted-foreground italic">No description</span>}
          </TableCell>
          <TableCell className="p-2 text-sm text-muted-foreground w-36">
            {entry.looking || entry.location || ""}
          </TableCell>
          <TableCell className="p-2 w-24">
            {entry.photoUrl ? (
              <a
                href={`/api/storage${entry.photoUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:underline flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                View <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">No photo</span>
            )}
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PhotosWorking() {
  const { data: structureIds, isLoading: idsLoading } = useListStructureIds();
  const [selectedStructureId, setSelectedStructureId] = useState<string>("");
  const [selectedLogIds, setSelectedLogIds] = useState<Set<number>>(new Set());

  const { data: logs, isLoading: logsLoading } = useListPhotoLogsByStructure(
    selectedStructureId,
    { query: { enabled: !!selectedStructureId } }
  );

  // When structure changes, select all logs by default
  const handleStructureChange = (val: string) => {
    setSelectedStructureId(val);
    setSelectedLogIds(new Set()); // will be populated after logs load
  };

  // Auto-select all logs when they load
  const prevLogsRef = useRef<number[]>([]);
  if (logs && logs.length > 0) {
    const currentIds = logs.map((l) => l.id);
    const prev = prevLogsRef.current;
    if (JSON.stringify(currentIds) !== JSON.stringify(prev)) {
      prevLogsRef.current = currentIds;
      // Only auto-select on first load of this structure
      if (selectedLogIds.size === 0) {
        // Use setTimeout to avoid setState during render
        setTimeout(() => setSelectedLogIds(new Set(currentIds)), 0);
      }
    }
  }

  const activeLogs = logs?.filter((l) => selectedLogIds.has(l.id)) ?? [];

  const toggleLog = (id: number) => {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedLogIds(new Set(logs?.map((l) => l.id) ?? []));
  const selectNone = () => setSelectedLogIds(new Set());

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-muted-foreground hover:text-foreground text-sm font-medium transition-colors">
            ← Dashboard
          </Link>
          <div className="h-4 w-px bg-border" />
          <h1 className="text-lg font-bold">Photos Working View</h1>
        </div>
      </header>

      <main className="flex-1 p-6 flex flex-col gap-4 max-w-[1400px] mx-auto w-full">
        {/* Controls */}
        <Card className="shadow-xs border-primary/20">
          <CardContent className="p-4 flex flex-col gap-4">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Structure ID</span>
                <Select value={selectedStructureId} onValueChange={handleStructureChange}>
                  <SelectTrigger className="w-52 h-8 text-sm bg-secondary/20">
                    <SelectValue placeholder={idsLoading ? "Loading…" : "Select structure"} />
                  </SelectTrigger>
                  <SelectContent>
                    {structureIds?.map((id) => (
                      <SelectItem key={id} value={id}>{id}</SelectItem>
                    ))}
                    {!idsLoading && (!structureIds || structureIds.length === 0) && (
                      <SelectItem value="_none" disabled>No structures found</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {logs && logs.length > 0 && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Photo Logs ({logs.length})
                    </span>
                    <button onClick={selectAll} className="text-xs text-primary hover:underline">All</button>
                    <span className="text-muted-foreground text-xs">/</span>
                    <button onClick={selectNone} className="text-xs text-primary hover:underline">None</button>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {logs.map((log) => (
                      <label key={log.id} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={selectedLogIds.has(log.id)}
                          onCheckedChange={() => toggleLog(log.id)}
                        />
                        <span className="text-sm">{log.title || `Log #${log.id}`}</span>
                        {log.date && (
                          <span className="text-xs text-muted-foreground">
                            ({format(new Date(log.date), "M/d/yy")})
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {logsLoading && selectedStructureId && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading logs…
                </div>
              )}
            </div>

            {selectedStructureId && activeLogs.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Showing <strong>{activeLogs.length}</strong> log{activeLogs.length !== 1 ? "s" : ""} for structure <strong>{selectedStructureId}</strong>.
                Click any thumbnail to upload a photo — it saves automatically.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Combined table */}
        {!selectedStructureId ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            Select a structure ID above to start working.
          </div>
        ) : activeLogs.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            {logsLoading ? "Loading…" : "No logs selected. Check at least one log above."}
          </div>
        ) : (
          <Card className="flex-1 flex flex-col overflow-hidden shadow-xs border-primary/20">
            <div className="flex-1 overflow-auto">
              <Table>
                <TableHeader className="bg-card sticky top-0 z-10 shadow-sm">
                  <TableRow>
                    <TableHead className="w-20">Photo</TableHead>
                    <TableHead className="w-20">Photo #</TableHead>
                    <TableHead className="w-32">Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="w-36">Looking / Location</TableHead>
                    <TableHead className="w-24">File</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeLogs.map((log) => (
                    <LogEntries key={log.id} log={log} showLogColumn={activeLogs.length > 1} />
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}

import React, { useState, useEffect, useRef } from "react";
import { useRoute, Link } from "wouter";
import { 
  useGetPhotoLog, 
  useUpdatePhotoLog, 
  useListPhotoEntries, 
  useCreatePhotoEntry, 
  useUpdatePhotoEntry, 
  useDeletePhotoEntry, 
  useReorderPhotoEntries,
  useGetPhotoLogSummary,
  getGetPhotoLogQueryKey,
  getListPhotoEntriesQueryKey,
  getGetPhotoLogSummaryQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { exportPhotoLogToPDF } from "@/lib/pdf-export";
import { GripVertical, Trash2, FileEdit, Download, Plus } from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function InlineEdit({ 
  value, 
  onSave, 
  placeholder = "", 
  className = "" 
}: { 
  value: string; 
  onSave: (val: string) => void; 
  placeholder?: string;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setVal(value);
  }, [value]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editing]);

  const handleBlur = () => {
    setEditing(false);
    if (val !== value) {
      onSave(val);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      inputRef.current?.blur();
    } else if (e.key === "Escape") {
      setVal(value);
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <Input
        ref={inputRef}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={`h-7 py-1 px-2 text-sm ${className}`}
      />
    );
  }

  return (
    <div 
      className={`min-h-7 py-1 px-2 text-sm cursor-text border border-transparent hover:border-border rounded ${className} ${!val ? 'text-muted-foreground italic' : ''}`}
      onClick={() => setEditing(true)}
    >
      {val || placeholder}
    </div>
  );
}

function HeaderField({ label, value, onSave }: { label: string, value: string, onSave: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
      <InlineEdit value={value || ""} onSave={onSave} placeholder="-" className="w-full bg-secondary/20 font-mono text-sm" />
    </div>
  );
}

function HeaderToggle({ label, checked, onChange }: { label: string, checked: boolean, onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center space-x-2">
      <Checkbox id={`toggle-${label}`} checked={checked} onCheckedChange={(v) => onChange(v as boolean)} />
      <label htmlFor={`toggle-${label}`} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer">
        {label}
      </label>
    </div>
  );
}

function SortableRow({ entry, index, logId }: { entry: any, index: number, logId: number }) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const deleteEntry = useDeletePhotoEntry();
  
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: entry.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 0,
    opacity: isDragging ? 0.8 : 1,
  };

  const handleUpdate = (field: string, val: any) => {
    updateEntry.mutate({ logId, id: entry.id, data: { [field]: val } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
      }
    });
  };

  return (
    <TableRow ref={setNodeRef} style={style} className={`bg-card ${isDragging ? 'shadow-md border-primary/50' : ''}`}>
      <TableCell className="w-10 text-center p-1">
        <button {...attributes} {...listeners} className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing p-1">
          <GripVertical className="h-4 w-4" />
        </button>
      </TableCell>
      <TableCell className="p-1 w-24">
        <InlineEdit value={entry.photoNumber || ""} onSave={(v) => handleUpdate("photoNumber", v)} />
      </TableCell>
      <TableCell className="p-1 w-48">
        <InlineEdit value={entry.location || ""} onSave={(v) => handleUpdate("location", v)} />
      </TableCell>
      <TableCell className="p-1 w-48">
        <InlineEdit value={entry.looking || ""} onSave={(v) => handleUpdate("looking", v)} />
      </TableCell>
      <TableCell className="p-1">
        <InlineEdit value={entry.description || ""} onSave={(v) => handleUpdate("description", v)} />
      </TableCell>
      <TableCell className="p-1 w-16 text-center">
        <Checkbox 
          checked={!!entry.isRequired} 
          onCheckedChange={(c) => handleUpdate("isRequired", !!c)} 
        />
      </TableCell>
      <TableCell className="p-1 w-12 text-right">
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          onClick={() => {
            if (confirm("Delete this entry?")) {
              deleteEntry.mutate({ logId, id: entry.id }, {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
                  queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
                }
              });
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

export default function PhotoLogEditor() {
  const [, params] = useRoute("/logs/:id");
  const logId = parseInt(params?.id || "0", 10);
  const queryClient = useQueryClient();

  const { data: log, isLoading: logLoading } = useGetPhotoLog(logId, { query: { enabled: !!logId, queryKey: getGetPhotoLogQueryKey(logId) } });
  const { data: entries, isLoading: entriesLoading } = useListPhotoEntries(logId, { query: { enabled: !!logId, queryKey: getListPhotoEntriesQueryKey(logId) } });
  const { data: summary } = useGetPhotoLogSummary(logId, { query: { enabled: !!logId, queryKey: getGetPhotoLogSummaryQueryKey(logId) } });

  const updateLog = useUpdatePhotoLog();
  const createEntry = useCreatePhotoEntry();
  const reorderEntries = useReorderPhotoEntries();

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !entries) return;
    if (active.id !== over.id) {
      const oldIndex = entries.findIndex((i) => i.id === active.id);
      const newIndex = entries.findIndex((i) => i.id === over.id);
      const newArray = arrayMove(entries, oldIndex, newIndex);
      
      const updates = newArray.map((entry, index) => ({ id: entry.id, sortOrder: index }));
      
      // Optimistic update
      queryClient.setQueryData(getListPhotoEntriesQueryKey(logId), newArray);
      
      reorderEntries.mutate({ logId, data: { entries: updates } }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        }
      });
    }
  };

  if (logLoading) return <div className="p-8 text-center text-muted-foreground">Loading...</div>;
  if (!log) return <div className="p-8 text-center text-destructive">Log not found</div>;

  const handleUpdateLog = (field: string, value: any) => {
    updateLog.mutate({ id: logId, data: { [field]: value } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetPhotoLogQueryKey(logId) })
    });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-muted-foreground hover:text-foreground text-sm font-medium transition-colors">
            ← Dashboard
          </Link>
          <div className="h-4 w-px bg-border"></div>
          <InlineEdit 
            value={log.title || ""} 
            onSave={(v) => handleUpdateLog("title", v)} 
            placeholder="Untitled Log"
            className="text-lg font-bold min-w-[200px]"
          />
        </div>
        <div className="flex items-center gap-3">
          {summary && (
            <div className="flex gap-4 text-sm mr-4 text-muted-foreground">
              <span>Total: <strong className="text-foreground">{summary.totalEntries}</strong></span>
              <span>Req: <strong className="text-foreground">{summary.requiredCount}</strong></span>
            </div>
          )}
          <Link href={`/logs/${logId}/rename`}>
            <Button variant="outline" size="sm" className="gap-2">
              <FileEdit className="h-4 w-4" /> Rename Files
            </Button>
          </Link>
          <Button variant="default" size="sm" className="gap-2" onClick={() => exportPhotoLogToPDF(log, entries || [])}>
            <Download className="h-4 w-4" /> Export PDF
          </Button>
        </div>
      </header>

      <main className="flex-1 p-6 flex flex-col gap-6 max-w-[1400px] mx-auto w-full">
        {/* Header Metadata section */}
        <Card className="shadow-xs border-primary/20">
          <CardContent className="p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
            <HeaderField label="Structure ID" value={log.structureId || ""} onSave={(v) => handleUpdateLog("structureId", v)} />
            <HeaderField label="Date" value={log.date || ""} onSave={(v) => handleUpdateLog("date", v)} />
            <HeaderField label="Team" value={log.team || ""} onSave={(v) => handleUpdateLog("team", v)} />
            <HeaderField label="Camera" value={log.camera || ""} onSave={(v) => handleUpdateLog("camera", v)} />
            <HeaderField label="Orientation" value={log.orientation || ""} onSave={(v) => handleUpdateLog("orientation", v)} />
            <HeaderField label="Upstream" value={log.upstream || ""} onSave={(v) => handleUpdateLog("upstream", v)} />
            
            <HeaderField label="Latitude" value={log.latitude || ""} onSave={(v) => handleUpdateLog("latitude", v)} />
            <HeaderField label="Longitude" value={log.longitude || ""} onSave={(v) => handleUpdateLog("longitude", v)} />
            <HeaderField label="Rail Height" value={log.railHeight || ""} onSave={(v) => handleUpdateLog("railHeight", v)} />
            <HeaderField label="Overlay Thk" value={log.overlayThickness || ""} onSave={(v) => handleUpdateLog("overlayThickness", v)} />
            <HeaderField label="Fill Depth" value={log.fillDepth || ""} onSave={(v) => handleUpdateLog("fillDepth", v)} />
            
            <div className="flex gap-2">
              <HeaderField label="Sheet" value={String(log.sheet || "")} onSave={(v) => handleUpdateLog("sheet", parseInt(v) || null)} />
              <HeaderField label="Of" value={String(log.sheetOf || "")} onSave={(v) => handleUpdateLog("sheetOf", parseInt(v) || null)} />
            </div>

            <div className="col-span-full flex flex-wrap gap-6 pt-2 mt-2 border-t border-border/50">
              <HeaderToggle label="Status Change" checked={!!log.statusChange} onChange={(v) => handleUpdateLog("statusChange", v)} />
              <HeaderToggle label="Special Inspection" checked={!!log.specialInspectionNeeded} onChange={(v) => handleUpdateLog("specialInspectionNeeded", v)} />
              <HeaderToggle label="Underwater" checked={!!log.underwaterInspection} onChange={(v) => handleUpdateLog("underwaterInspection", v)} />
              <HeaderToggle label="Fracture Critical" checked={!!log.fractureCritical} onChange={(v) => handleUpdateLog("fractureCritical", v)} />
              <HeaderToggle label="Critical Finding" checked={!!log.criticalFinding} onChange={(v) => handleUpdateLog("criticalFinding", v)} />
            </div>
          </CardContent>
        </Card>

        {/* Entries Table */}
        <Card className="flex-1 flex flex-col overflow-hidden shadow-xs border-primary/20">
          <div className="flex items-center justify-between p-2 border-b bg-muted/30">
            <div className="text-sm font-semibold pl-2">Photo Entries</div>
            <Button size="sm" variant="ghost" onClick={() => {
              const maxSort = entries?.length ? Math.max(...entries.map(e => e.sortOrder)) : 0;
              createEntry.mutate({ logId, data: { sortOrder: maxSort + 1 } }, {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
                  queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
                }
              });
            }} className="h-8 gap-1">
              <Plus className="h-4 w-4" /> Add Row
            </Button>
          </div>
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader className="bg-card sticky top-0 z-10 shadow-sm">
                <TableRow>
                  <TableHead className="w-10"></TableHead>
                  <TableHead className="w-24">Photo #</TableHead>
                  <TableHead className="w-48">Location</TableHead>
                  <TableHead className="w-48">Looking</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-16 text-center">Req</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entriesLoading ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8">Loading...</TableCell></TableRow>
                ) : !entries || entries.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No photos added yet.</TableCell></TableRow>
                ) : (
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={entries.map(e => e.id)} strategy={verticalListSortingStrategy}>
                      {entries.map((entry, index) => (
                        <SortableRow key={entry.id} entry={entry} index={index} logId={logId} />
                      ))}
                    </SortableContext>
                  </DndContext>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </main>
    </div>
  );
}

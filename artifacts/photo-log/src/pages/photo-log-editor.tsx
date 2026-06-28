import { useState, useEffect, useRef, useMemo } from "react";
import { useRoute, useLocation, Link } from "wouter";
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
  getGetPhotoLogSummaryQueryKey,
  getListPhotoLogsQueryKey,
} from "@workspace/api-client-react";
import { enqueue, makeTempId, makeOpId, isTempId } from "@/lib/offline-queue";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { exportPhotoLogToPDF } from "@/lib/pdf-export";
import { parsePdfPhotoLog, normalizeDesc, type ParsedPhotoRow } from "@/lib/pdf-import";
import { exportPhotoLogToXlsx, parseXlsxPhotoLog } from "@/lib/photo-log-excel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GripVertical, Trash2, Copy, FileEdit, Download, Plus, Upload, Loader2, ChevronDown, ChevronRight, EyeOff, Monitor, Smartphone, ImageIcon, X, RotateCcw, FileSpreadsheet, FileText, Map as MapIcon } from "lucide-react";
import DefectMapPanel, { type MapEntry } from "@/components/defect-map-panel";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DIRECTION_OPTIONS } from "@/lib/nc-template";
import { getTemplateEntries, getTemplateList, type ColumnVisibility } from "@/lib/template-store";
import React from "react";

// ── Photo range validation ───────────────────────────────────────────────────
function validatePhotoRange(startStr: string, endStr: string): string | null {
  if (!endStr.trim()) return null;
  const start = parseInt(startStr, 10);
  const end = parseInt(endStr, 10);
  if (isNaN(start) || isNaN(end)) return null;
  if (end <= start) return `End photo # (${end}) must be greater than start # (${start}).`;
  if (end - start > 5) {
    return `End photo # (${end}) is more than 5 higher than start # (${start}) — this would create ${end - start + 1} rows. Check for a typo.`;
  }
  return null;
}

// ── Inline text edit ────────────────────────────────────────────────────────
function InlineEdit({
  value,
  onSave,
  placeholder = "",
  className = "",
}: {
  value: string;
  onSave: (val: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setVal(value); }, [value]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const commit = () => {
    setEditing(false);
    if (val !== value) onSave(val);
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") inputRef.current?.blur();
    else if (e.key === "Escape") { setVal(value); setEditing(false); }
  };

  if (editing) {
    return (
      <Input
        ref={inputRef}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className={`h-7 py-1 px-2 text-sm ${className}`}
      />
    );
  }
  return (
    <div
      className={`min-h-7 py-1 px-2 text-sm cursor-text border border-transparent hover:border-border rounded ${className} ${!val ? "text-muted-foreground italic" : ""}`}
      onClick={() => setEditing(true)}
    >
      {val || placeholder}
    </div>
  );
}

// ── Photo number cell — always-visible input, double-click auto-fills ────────
function PhotoNumCell({
  value,
  onSave,
  onAutoFill,
}: {
  value: string;
  onSave: (v: string) => void;
  onAutoFill?: () => void;
}) {
  const [val, setVal] = useState(value);
  useEffect(() => { setVal(value); }, [value]);

  const commit = () => {
    if (val !== value) onSave(val);
  };

  return (
    <input
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      onDoubleClick={() => onAutoFill?.()}
      placeholder="—"
      className="w-full h-7 py-1 px-2 text-sm bg-transparent border border-transparent hover:border-border focus:border-border focus:outline-none rounded font-mono"
    />
  );
}

// ── Upload helper ─────────────────────────────────────────────────────────────
async function uploadFile(file: File): Promise<string> {
  const urlRes = await fetch("/api/storage/uploads/request-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!urlRes.ok) throw new Error("Failed to get upload URL");
  const { uploadURL, objectPath } = await urlRes.json();
  const uploadRes = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!uploadRes.ok) throw new Error("Upload failed");
  return objectPath as string;
}

// ── Device gallery cell ───────────────────────────────────────────────────────
function DeviceCameraCell({
  photoUrl,
  onSavePhotoUrl,
}: {
  photoUrl: string | null | undefined;
  onSavePhotoUrl: (objectPath: string) => void;
}) {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const objectPath = await uploadFile(file);
      onSavePhotoUrl(objectPath);
    } catch {
      alert("Photo upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
    }
  };

  const imgSrc = photoUrl ? `/api/storage${photoUrl}` : null;

  return (
    <div className="flex items-center gap-1">
      {/* Gallery input — opens photo library */}
      <input ref={galleryInputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />

      {imgSrc ? (
        /* When a photo exists — thumbnail click opens gallery for replacement */
        <button
          onClick={(e) => { e.stopPropagation(); galleryInputRef.current?.click(); }}
          disabled={uploading}
          title="Replace photo from gallery"
          className="relative h-9 w-12 rounded overflow-hidden border border-border hover:border-primary/50 transition-colors flex-shrink-0"
        >
          <img src={imgSrc} alt="photo" className="w-full h-full object-cover" />
          {uploading && (
            <div className="absolute inset-0 bg-background/70 flex items-center justify-center">
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
            </div>
          )}
        </button>
      ) : (
        /* When no photo — gallery button */
        <button
          onClick={(e) => { e.stopPropagation(); galleryInputRef.current?.click(); }}
          disabled={uploading}
          title="Choose from gallery"
          className="flex items-center gap-1 h-7 px-2 rounded border border-dashed border-border hover:border-primary/60 hover:bg-primary/5 text-muted-foreground hover:text-primary transition-colors text-xs"
        >
          {uploading
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : <ImageIcon className="h-3.5 w-3.5" />}
          {uploading ? "Uploading…" : "Gallery"}
        </button>
      )}
    </div>
  );
}

// ── Header field (text) ──────────────────────────────────────────────────────
function HeaderField({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
      <InlineEdit value={value} onSave={onSave} placeholder="-" className="w-full bg-secondary/20 text-sm" />
    </div>
  );
}

// ── Header field (dropdown) ──────────────────────────────────────────────────
function HeaderDropdown({
  label,
  value,
  options,
  onSave,
}: {
  label: string;
  value: string;
  options: string[];
  onSave: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
      <Select value={value || ""} onValueChange={onSave}>
        <SelectTrigger className="h-8 text-sm bg-secondary/20 border-transparent hover:border-border">
          <SelectValue placeholder="-" />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>{o}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// ── Header toggle (checkbox) ─────────────────────────────────────────────────
function HeaderToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center space-x-2">
      <Checkbox id={`toggle-${label}`} checked={checked} onCheckedChange={(v) => onChange(v as boolean)} />
      <label htmlFor={`toggle-${label}`} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer">
        {label}
      </label>
    </div>
  );
}

// ── Photo counter strip ──────────────────────────────────────────────────────
function PhotoCounter({
  prefix, pad, first, current, last,
  onPrefixChange, onPadChange, onFirstChange, onCurrentChange, onLastChange,
}: {
  prefix: string; pad: number; first: string; current: string; last: string;
  onPrefixChange: (v: string) => void;
  onPadChange: (v: number) => void;
  onFirstChange: (v: string) => void;
  onCurrentChange: (v: string) => void;
  onLastChange: (v: string) => void;
}) {
  const fieldCls = "h-8 font-mono text-sm bg-secondary/20 border-transparent hover:border-border focus:border-border w-28 text-center";
  const currentNum = parseInt(current, 10);
  const previewName = prefix && !isNaN(currentNum)
    ? `${prefix}${String(currentNum).padStart(pad, "0")}`
    : null;
  return (
    <Card className="shadow-xs border-primary/20">
      <CardContent className="p-3 flex items-center gap-6 flex-wrap">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Photo Counter</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">Prefix</span>
          <Input
            value={prefix}
            onChange={(e) => onPrefixChange(e.target.value)}
            className={`${fieldCls} w-24`}
            placeholder="e.g. MRM"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">Pad</span>
          <Input
            type="number"
            min={1}
            max={8}
            value={pad}
            onChange={(e) => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v >= 1 && v <= 8) onPadChange(v); }}
            className={`${fieldCls} w-16`}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">First</span>
          <Input
            value={first}
            onChange={(e) => onFirstChange(e.target.value)}
            className={fieldCls}
            placeholder="—"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Current</span>
          <Input
            value={current}
            onChange={(e) => onCurrentChange(e.target.value)}
            className={`${fieldCls} ring-1 ring-primary/30 bg-primary/5`}
            placeholder="—"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Last</span>
          <Input
            value={last}
            onChange={(e) => onLastChange(e.target.value)}
            className={fieldCls}
            placeholder="—"
          />
        </div>
        {previewName && (
          <span className="text-xs font-mono text-muted-foreground bg-muted/40 rounded px-2 py-1 whitespace-nowrap" title="Expected filename (prefix + padded number)">
            {previewName}
          </span>
        )}
        <p className="hidden sm:block text-xs text-muted-foreground ml-auto italic">Double-click a Photo # cell to stamp &amp; advance</p>
      </CardContent>
    </Card>
  );
}

// ── Sortable table row ───────────────────────────────────────────────────────
function SortableRow({
  entry, logId, isNC, isDefect, defectCategoryOptions, fuaLabel, hiddenColumns, onAutoFillPhotoNum, onCopyRow, inputMethod, highlighted,
}: {
  entry: any;
  logId: number;
  isNC: boolean;
  isDefect?: boolean;
  defectCategoryOptions?: Map<string, number>;
  fuaLabel?: string;
  hiddenColumns?: ColumnVisibility;
  onAutoFillPhotoNum?: (entryId: number) => void;
  onCopyRow?: () => void;
  inputMethod?: "digital" | "device";
  highlighted?: boolean;
}) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const deleteEntry = useDeletePhotoEntry();

  const [catVal, setCatVal] = useState(entry.category || "");
  useEffect(() => { setCatVal(entry.category || ""); }, [entry.category]);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : 0, opacity: isDragging ? 0.8 : 1 };

  const handleUpdate = (field: string, val: any) => {
    updateEntry.mutate({ logId, id: entry.id, data: { [field]: val } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }),
    });
  };

  const handleDelete = () => {
    if (!confirm("Delete this entry?")) return;
    deleteEntry.mutate({ logId, id: entry.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
    });
  };

  const commitCategory = () => {
    const trimmed = catVal.trim();
    if (trimmed !== (entry.category || "")) {
      handleUpdate("category", trimmed);
      if (trimmed && defectCategoryOptions) {
        const dso = defectCategoryOptions.get(trimmed);
        if (dso != null) handleUpdate("dso", dso);
      }
    }
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      data-entry-id={entry.id}
      className={`bg-card ${isDragging ? "shadow-md border-primary/50" : ""} ${highlighted ? "ring-2 ring-inset ring-primary/60 bg-primary/5" : ""}`}
    >
      {/* ── Mobile card (shown below sm breakpoint) ── */}
      <TableCell className="sm:hidden p-3" colSpan={99}>
        <div className="flex gap-2.5">
          <button {...attributes} {...listeners} className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing mt-0.5 flex-shrink-0">
            <GripVertical className="h-4 w-4" />
          </button>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                {isDefect && !hiddenColumns?.defFua && (
                  <label className="flex items-center gap-1 cursor-pointer shrink-0">
                    <Checkbox checked={!!entry.fua} onCheckedChange={(c) => handleUpdate("fua", !!c)} className="h-3.5 w-3.5" />
                    <span className="text-xs text-muted-foreground">{fuaLabel}</span>
                  </label>
                )}
                {isDefect && (
                  <div className="flex-1 min-w-0">
                    <input
                      list={`defcat-mob-${entry.id}`}
                      value={catVal}
                      onChange={(e) => setCatVal(e.target.value)}
                      onBlur={commitCategory}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        else if (e.key === "Escape") { setCatVal(entry.category || ""); (e.target as HTMLInputElement).blur(); }
                      }}
                      placeholder="Category…"
                      className="w-full h-7 rounded-md border border-input bg-background px-2 py-1 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    <datalist id={`defcat-mob-${entry.id}`}>
                      {defectCategoryOptions && Array.from(defectCategoryOptions.keys()).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>
              <div className="shrink-0 flex flex-col items-center gap-0.5">
                {inputMethod === "device" ? (
                  <>
                    <DeviceCameraCell photoUrl={entry.photoUrl} onSavePhotoUrl={(path) => handleUpdate("photoUrl", path)} />
                    {entry.photoName && (
                      <span className="text-[9px] font-mono text-muted-foreground text-center leading-tight break-all w-20">{entry.photoName}</span>
                    )}
                  </>
                ) : (
                  <div className="w-20">
                    <PhotoNumCell value={entry.photoNumber || ""} onSave={(v) => handleUpdate("photoNumber", v)} onAutoFill={onAutoFillPhotoNum ? () => onAutoFillPhotoNum(entry.id) : undefined} />
                  </div>
                )}
              </div>
            </div>
            <InlineEdit value={entry.description || ""} onSave={(v) => handleUpdate("description", v)} placeholder="Description" className="w-full" />
            {(!isNC && (entry.location || entry.looking)) && (
              <div className="flex gap-3 text-xs text-muted-foreground flex-wrap">
                {entry.location && <span>{entry.location}</span>}
                {entry.looking && <span className="opacity-70">↗ {entry.looking}</span>}
              </div>
            )}
            {isNC && entry.looking && (
              <div className="text-xs text-muted-foreground">↗ {entry.looking}</div>
            )}
            {(entry.gpsLat != null || entry.altitudeFt != null || entry.headingDeg != null) && (
              <div className="flex gap-2 flex-wrap mt-0.5">
                {entry.gpsLat != null && entry.gpsLon != null && (
                  <span className="text-[10px] font-mono text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5 select-all">
                    {entry.gpsLat.toFixed(5)}, {entry.gpsLon.toFixed(5)}
                    {entry.gpsAccuracyFt != null && ` ±${Math.round(entry.gpsAccuracyFt)}ft`}
                  </span>
                )}
                {entry.altitudeFt != null && (
                  <span className="text-[10px] text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5">
                    {Math.round(entry.altitudeFt)} ft elev
                  </span>
                )}
                {entry.headingDeg != null && (
                  <span className="text-[10px] text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5">
                    {Math.round(entry.headingDeg)}° heading
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-0.5 items-end shrink-0">
            {onCopyRow && (
              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={onCopyRow} title="Copy row">
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={handleDelete}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </TableCell>

      {/* ── Desktop table cells (hidden below sm breakpoint) ── */}
      {isDefect && !hiddenColumns?.defFua && (
        <TableCell className="hidden sm:table-cell p-1 w-14 text-center" title={fuaLabel ?? "FUA?"}>
          <Checkbox checked={!!entry.fua} onCheckedChange={(c) => handleUpdate("fua", !!c)} className="mx-auto" />
        </TableCell>
      )}
      <TableCell className="hidden sm:table-cell w-8 text-center p-1">
        <button {...attributes} {...listeners} className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing p-1">
          <GripVertical className="h-4 w-4" />
        </button>
      </TableCell>
      <TableCell className="hidden sm:table-cell p-1 w-24">
        {inputMethod === "device" ? (
          <div className="flex flex-col items-center gap-0.5">
            <DeviceCameraCell photoUrl={entry.photoUrl} onSavePhotoUrl={(path) => handleUpdate("photoUrl", path)} />
            {entry.photoName && (
              <span className="text-[9px] font-mono text-muted-foreground text-center leading-tight break-all w-20">{entry.photoName}</span>
            )}
          </div>
        ) : (
          <PhotoNumCell value={entry.photoNumber || ""} onSave={(v) => handleUpdate("photoNumber", v)} onAutoFill={onAutoFillPhotoNum ? () => onAutoFillPhotoNum(entry.id) : undefined} />
        )}
      </TableCell>
      {!hiddenColumns?.photoEnd && (
        <TableCell className="hidden sm:table-cell p-1 w-24">
          <InlineEdit
            value={entry.photoEndNumber || ""}
            onSave={(v) => {
              const err = validatePhotoRange(entry.photoNumber || "", v);
              if (err) { alert(err); return; }
              handleUpdate("photoEndNumber", v);
            }}
            placeholder="—"
          />
        </TableCell>
      )}
      {isDefect && (
        <TableCell className="hidden sm:table-cell p-1 w-44">
          <input
            list={`defcat-${entry.id}`}
            value={catVal}
            onChange={(e) => setCatVal(e.target.value)}
            onBlur={commitCategory}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              else if (e.key === "Escape") { setCatVal(entry.category || ""); (e.target as HTMLInputElement).blur(); }
            }}
            placeholder="Select category…"
            className="w-full h-7 rounded-md border border-input bg-background px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <datalist id={`defcat-${entry.id}`}>
            {defectCategoryOptions && Array.from(defectCategoryOptions.keys()).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </TableCell>
      )}
      {!isNC && !(isDefect ? hiddenColumns?.defLocation : hiddenColumns?.invLocation) && (
        <TableCell className="hidden sm:table-cell p-1 w-40">
          <InlineEdit value={entry.location || ""} onSave={(v) => handleUpdate("location", v)} />
        </TableCell>
      )}
      <TableCell className="hidden sm:table-cell p-1">
        <InlineEdit value={entry.description || ""} onSave={(v) => handleUpdate("description", v)} />
        {(entry.gpsLat != null || entry.altitudeFt != null || entry.headingDeg != null) && (
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {entry.gpsLat != null && entry.gpsLon != null && (
              <span className="text-[10px] font-mono text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5 select-all" title="GPS coordinates at shutter time">
                {entry.gpsLat.toFixed(5)}, {entry.gpsLon.toFixed(5)}
                {entry.gpsAccuracyFt != null && ` ±${Math.round(entry.gpsAccuracyFt)}ft`}
              </span>
            )}
            {entry.altitudeFt != null && (
              <span className="text-[10px] text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5" title="Altitude at shutter time">
                {Math.round(entry.altitudeFt)} ft elev
              </span>
            )}
            {entry.headingDeg != null && (
              <span className="text-[10px] text-muted-foreground/70 bg-muted/40 rounded px-1 py-0.5" title="Camera heading at shutter time">
                {Math.round(entry.headingDeg)}° heading
              </span>
            )}
          </div>
        )}
      </TableCell>
      {!isNC && !(isDefect ? hiddenColumns?.defLooking : hiddenColumns?.invLooking) && (
        <TableCell className="hidden sm:table-cell p-1 w-40">
          <InlineEdit value={entry.looking || ""} onSave={(v) => handleUpdate("looking", v)} />
        </TableCell>
      )}
      {isNC && !(isDefect ? hiddenColumns?.defLooking : hiddenColumns?.invLooking) && (
        <TableCell className="hidden sm:table-cell p-1 w-48 text-xs text-muted-foreground">
          {entry.looking || ""}
        </TableCell>
      )}
      {!(isDefect ? hiddenColumns?.defRepairCategory : hiddenColumns?.invRepairCategory) && (
        <TableCell className="hidden sm:table-cell p-1 w-20">
          <select
            value={entry.repairCategory ?? ""}
            onChange={(e) => handleUpdate("repairCategory", e.target.value || null)}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            <option value="CX">CX</option>
            <option value="PX">PX</option>
            <option value="FX">FX</option>
          </select>
        </TableCell>
      )}
      {!(isDefect ? hiddenColumns?.defCommentStatus : hiddenColumns?.invCommentStatus) && (
        <TableCell className="hidden sm:table-cell p-1 w-28">
          <select
            value={entry.commentStatus ?? ""}
            onChange={(e) => handleUpdate("commentStatus", e.target.value || null)}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            <option value="New">New</option>
            <option value="Updated">Updated</option>
            <option value="No change">No change</option>
          </select>
        </TableCell>
      )}
      {!(isDefect ? hiddenColumns?.defReportFlag : hiddenColumns?.invReportFlag) && (
        <TableCell className="hidden sm:table-cell p-1 w-20">
          <select
            value={entry.reportFlag == null ? "" : entry.reportFlag ? "Yes" : "No"}
            onChange={(e) => handleUpdate("reportFlag", e.target.value === "" ? undefined : e.target.value === "Yes")}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
          </select>
        </TableCell>
      )}
      <TableCell className="hidden sm:table-cell p-1 w-20 text-right">
        <div className="flex items-center justify-end gap-0.5">
          {onCopyRow && (
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary" onClick={onCopyRow} title="Copy row (blank photo #)">
              <Copy className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={handleDelete}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

// ── Grouped rows (all states) ─────────────────────────────────────────────────
function computeColSpan(isNC: boolean, isDefect: boolean, hc: ColumnVisibility | undefined): number {
  let n = 4; // grip + photo# start + description + action
  if (!hc?.photoEnd) n++; // photo# end column
  if (isDefect) {
    if (!hc?.defFua) n++;
    n++; // category always on defect
    if (!isNC && !hc?.defLocation) n++;
    if (!hc?.defLooking) n++;
    if (!hc?.defRepairCategory) n++;
    if (!hc?.defCommentStatus) n++;
    if (!hc?.defReportFlag) n++;
  } else {
    if (!isNC && !hc?.invLocation) n++;
    if (!hc?.invLooking) n++;
    if (!hc?.invRepairCategory) n++;
    if (!hc?.invCommentStatus) n++;
    if (!hc?.invReportFlag) n++;
  }
  return n;
}

function GroupedRows({
  entries, logId, isNC, isDefect, defectCategoryOptions, fuaLabel, hiddenColumns, onAutoFillPhotoNum, onAddToGroup, onCopyRow, inputMethod, highlightedEntryId,
}: {
  entries: any[];
  logId: number;
  isNC: boolean;
  isDefect?: boolean;
  defectCategoryOptions?: Map<string, number>;
  fuaLabel?: string;
  hiddenColumns?: ColumnVisibility;
  onAutoFillPhotoNum?: (entryId: number) => void;
  onAddToGroup: (category: string) => void;
  onCopyRow: (entry: any) => void;
  inputMethod?: "digital" | "device";
  highlightedEntryId?: number | null;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const groups: { category: string; items: any[] }[] = [];
  const seen = new Map<string, any[]>();
  for (const entry of entries) {
    const cat = entry.category || "Uncategorized";
    if (!seen.has(cat)) {
      const arr: any[] = [];
      seen.set(cat, arr);
      groups.push({ category: cat, items: arr });
    }
    seen.get(cat)!.push(entry);
  }

  const toggle = (cat: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });

  const colSpan = computeColSpan(isNC, !!isDefect, hiddenColumns);

  return (
    <>
      {groups.map(({ category, items }) => {
        const isCollapsed = collapsed.has(category);
        return (
          <React.Fragment key={`cat-${category}`}>
            {/* Group header */}
            <TableRow className="bg-muted/50 hover:bg-muted/70 select-none border-t-2 border-border/40 group/header">
              <TableCell colSpan={colSpan} className="py-1 px-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggle(category)}
                    className="text-muted-foreground hover:text-foreground transition-colors p-0.5"
                    title={isCollapsed ? "Show group" : "Hide group"}
                  >
                    {isCollapsed
                      ? <ChevronRight className="h-3.5 w-3.5" />
                      : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground flex-1">
                    {category}
                  </span>
                  <span className="text-xs text-muted-foreground/50 tabular-nums">
                    {isCollapsed ? `${items.length} hidden` : `${items.length}`}
                  </span>
                  <button
                    onClick={() => onAddToGroup(category)}
                    className="opacity-0 group-hover/header:opacity-100 transition-opacity flex items-center gap-1 text-xs text-muted-foreground hover:text-primary px-2 py-0.5 rounded hover:bg-primary/5"
                    title={`Add row to "${category}"`}
                  >
                    <Plus className="h-3 w-3" /> Add row
                  </button>
                  {isCollapsed && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground/50 italic">
                      <EyeOff className="h-3 w-3" /> hidden
                    </span>
                  )}
                </div>
              </TableCell>
            </TableRow>
            {/* Group rows */}
            {!isCollapsed && items.map((entry) => (
              <SortableRow
                key={entry.id}
                entry={entry}
                logId={logId}
                isNC={isNC}
                isDefect={isDefect}
                defectCategoryOptions={defectCategoryOptions}
                fuaLabel={fuaLabel}
                hiddenColumns={hiddenColumns}
                onAutoFillPhotoNum={onAutoFillPhotoNum}
                onCopyRow={() => onCopyRow(entry)}
                inputMethod={inputMethod}
                highlighted={highlightedEntryId === entry.id}
              />
            ))}
          </React.Fragment>
        );
      })}
    </>
  );
}

// ── PDF Import ───────────────────────────────────────────────────────────────
interface ImportRow extends ParsedPhotoRow {
  matchedEntryId: number | null;
  matchedDesc: string;
  included: boolean;
  entryType: "inventory" | "defect";
}

function buildImportRows(parsed: ParsedPhotoRow[], existingEntries: any[]): ImportRow[] {
  const used = new Set<number>();
  return parsed.map((row) => {
    let matchedEntryId: number | null = null;
    let matchedDesc = "";
    const norm = normalizeDesc(row.description);
    if (norm) {
      const match = existingEntries.find(
        (e) => !used.has(e.id) && normalizeDesc(e.description || "") === norm
      );
      if (match) {
        used.add(match.id);
        matchedEntryId = match.id;
        matchedDesc = match.description || "";
      }
    }
    // Matched rows update existing inventory entries; unmatched new rows default to defect
    const entryType: "inventory" | "defect" = matchedEntryId !== null ? "inventory" : "defect";
    return { ...row, matchedEntryId, matchedDesc, included: true, entryType };
  });
}

function PdfImportDialog({
  open,
  onClose,
  rows,
  availableEntries,
  onToggle,
  onToggleAll,
  onRowMatchChange,
  onTypeChange,
  onSetAllNewType,
  onApply,
  applying,
}: {
  open: boolean;
  onClose: () => void;
  rows: ImportRow[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  availableEntries: any[];
  onToggle: (idx: number) => void;
  onToggleAll: (val: boolean) => void;
  onRowMatchChange: (idx: number, entryId: number | null) => void;
  onTypeChange: (idx: number, type: "inventory" | "defect") => void;
  onSetAllNewType: (type: "inventory" | "defect") => void;
  onApply: () => void;
  applying: boolean;
}) {
  const safeRows = rows ?? [];
  const safeEntries = availableEntries ?? [];
  const claimedIds = new Set(safeRows.map((r) => r.matchedEntryId).filter(Boolean));

  const updates = safeRows.filter((r) => r.included && r.matchedEntryId !== null).length;
  const creates = safeRows.filter((r) => r.included && r.matchedEntryId === null && (r.description || r.photoNumber)).length;
  const allChecked = safeRows.length > 0 && safeRows.every((r) => r.included);
  const newRows = safeRows.filter((r) => r.matchedEntryId === null && (r.description || r.photoNumber));
  const allNewAreInventory = newRows.length > 0 && newRows.every((r) => r.entryType === "inventory");

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-5xl max-h-[85vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-5 pb-3 border-b">
          <DialogTitle>Import from PDF</DialogTitle>
          <DialogDescription>
            Unmatched rows default to <strong>Defect</strong>. Click the type badge to toggle a row, or use the bulk button to flip all new rows at once.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto px-2">
          <Table>
            <TableHeader className="sticky top-0 bg-card z-10 shadow-sm">
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox checked={allChecked} onCheckedChange={(v) => onToggleAll(!!v)} className="h-3.5 w-3.5" />
                </TableHead>
                <TableHead className="w-28">Photo #</TableHead>
                <TableHead className="w-36">Location</TableHead>
                <TableHead className="w-24">Looking</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-8 text-center">★</TableHead>
                <TableHead className="w-24">
                  <div className="flex flex-col gap-0.5">
                    <span>Type</span>
                    {newRows.length > 0 && (
                      <button
                        onClick={() => onSetAllNewType(allNewAreInventory ? "defect" : "inventory")}
                        className="text-[10px] font-normal text-primary underline underline-offset-2 leading-none whitespace-nowrap"
                        title="Toggle type for all new rows"
                      >
                        all → {allNewAreInventory ? "Defect" : "Inventory"}
                      </button>
                    )}
                  </div>
                </TableHead>
                <TableHead className="w-44">Status / Match</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {safeRows.map((row, idx) => {
                const isBlankDesc = !row.description;
                const isMatched = row.matchedEntryId !== null;
                const isNew = !isMatched && (row.description || row.photoNumber);
                const photoLabel = row.photoNumber
                  ? row.photoEndNumber
                    ? `${row.photoNumber}–${row.photoEndNumber}`
                    : row.photoNumber
                  : "—";

                return (
                  <TableRow key={idx} className={row.included ? "" : "opacity-35 bg-muted/30"}>
                    <TableCell className="py-1">
                      <Checkbox checked={row.included} onCheckedChange={() => onToggle(idx)} className="h-3.5 w-3.5" />
                    </TableCell>
                    <TableCell className="py-1 font-mono text-sm">{photoLabel}</TableCell>
                    <TableCell className="py-1 text-sm">{row.location || "—"}</TableCell>
                    <TableCell className="py-1 text-sm">{row.looking || "—"}</TableCell>
                    <TableCell className="py-1 text-sm">{row.description || <span className="text-muted-foreground italic text-xs">no description</span>}</TableCell>
                    <TableCell className="py-1 text-center">{row.fpdFlag ? "★" : ""}</TableCell>
                    <TableCell className="py-1">
                      {isMatched ? (
                        <Badge variant="outline" className="text-xs text-blue-500 border-blue-300">Inventory</Badge>
                      ) : isNew ? (
                        <button
                          onClick={() => onTypeChange(idx, row.entryType === "defect" ? "inventory" : "defect")}
                          title="Click to toggle type"
                          className="focus:outline-none"
                        >
                          {row.entryType === "defect" ? (
                            <Badge variant="outline" className="text-xs text-orange-600 border-orange-300 cursor-pointer hover:bg-orange-50">Defect</Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-green-600 border-green-300 cursor-pointer hover:bg-green-50">Inventory</Badge>
                          )}
                        </button>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-1">
                      {isMatched ? (
                        <Badge variant="outline" className="text-xs text-blue-600 border-blue-300">Update</Badge>
                      ) : isBlankDesc && row.photoNumber ? (
                        <Select
                          value={row.matchedEntryId?.toString() ?? "__none__"}
                          onValueChange={(v) => onRowMatchChange(idx, v === "__none__" ? null : Number(v))}
                        >
                          <SelectTrigger className="h-6 text-xs px-2 w-40">
                            <SelectValue placeholder="Match to entry…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">New row</SelectItem>
                            {safeEntries
                              .filter((e) => !claimedIds.has(e.id) || e.id === row.matchedEntryId)
                              .map((e) => (
                                <SelectItem key={e.id} value={e.id.toString()}>
                                  {e.description || e.category || `#${e.sortOrder}`}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      ) : row.description || row.photoNumber ? (
                        <Badge variant="outline" className="text-xs text-green-600 border-green-300">New row</Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">Skip</Badge>
                      )}
                    </TableCell>
                    <TableCell className="py-1">
                      {row.included ? (
                        <button
                          onClick={() => onToggle(idx)}
                          className="text-muted-foreground hover:text-destructive transition-colors"
                          title="Skip this row"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => onToggle(idx)}
                          className="text-muted-foreground hover:text-foreground transition-colors"
                          title="Restore this row"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="px-6 py-4 border-t flex items-center gap-4">
          <span className="text-sm text-muted-foreground mr-auto">
            {updates} update{updates !== 1 ? "s" : ""}, {creates} new row{creates !== 1 ? "s" : ""}
          </span>
          <Button variant="outline" onClick={onClose} disabled={applying}>Cancel</Button>
          <Button onClick={onApply} disabled={applying || (updates + creates === 0)} className="gap-2">
            {applying && <Loader2 className="h-4 w-4 animate-spin" />}
            Apply Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Add Row Dialog ────────────────────────────────────────────────────────────
const INV_EMPTY = { photoNumber: "", photoEndNumber: "", category: "", location: "", description: "", looking: "" };
const DEF_EMPTY = { fua: false, photoNumber: "", photoEndNumber: "", category: "", location: "", description: "", looking: "" };

function AddRowDialog({
  open, onClose, activeTab, isNC, hiddenColumns, fuaLabel, allDefectCategories, onAddInventory, onAddDefect,
}: {
  open: boolean;
  onClose: () => void;
  activeTab: "inventory" | "defect";
  isNC: boolean;
  hiddenColumns?: ColumnVisibility;
  fuaLabel: string;
  allDefectCategories: Map<string, number>;
  onAddInventory: (form: typeof INV_EMPTY) => void;
  onAddDefect: (form: typeof DEF_EMPTY) => void;
}) {
  const [inv, setInv] = useState(INV_EMPTY);
  const [def, setDef] = useState(DEF_EMPTY);

  useEffect(() => {
    if (open) { setInv(INV_EMPTY); setDef(DEF_EMPTY); }
  }, [open]);

  const inputCls = "w-full h-9 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

  const handleSubmit = () => {
    if (activeTab === "inventory") {
      onAddInventory(inv);
    } else {
      onAddDefect(def);
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{activeTab === "inventory" ? "Add Inventory Row" : "Add Defect Row"}</DialogTitle>
          <DialogDescription>
            Fill in any fields and click Add Row. All fields are optional.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          {/* Defect-only: FUA + Category */}
          {activeTab === "defect" && !hiddenColumns?.defFua && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <Checkbox checked={def.fua} onCheckedChange={(c) => setDef((p) => ({ ...p, fua: !!c }))} />
              <span className="text-sm font-medium">{fuaLabel}</span>
            </label>
          )}
          {activeTab === "defect" && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Category</label>
              <input
                list="dlg-defcat-list"
                value={def.category}
                onChange={(e) => setDef((p) => ({ ...p, category: e.target.value }))}
                placeholder="Select or type a category…"
                className={inputCls}
                autoFocus
              />
              <datalist id="dlg-defcat-list">
                {Array.from(allDefectCategories.keys()).map((n) => <option key={n} value={n} />)}
              </datalist>
            </div>
          )}

          {/* Photo # row */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Photo # (Start)</label>
              <input
                value={activeTab === "inventory" ? inv.photoNumber : def.photoNumber}
                onChange={(e) => activeTab === "inventory" ? setInv((p) => ({ ...p, photoNumber: e.target.value })) : setDef((p) => ({ ...p, photoNumber: e.target.value }))}
                placeholder="—"
                className={inputCls + " font-mono"}
                autoFocus={activeTab === "inventory"}
              />
            </div>
            {!hiddenColumns?.photoEnd && (
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Photo # (End)</label>
                <input
                  value={activeTab === "inventory" ? inv.photoEndNumber : def.photoEndNumber}
                  onChange={(e) => activeTab === "inventory" ? setInv((p) => ({ ...p, photoEndNumber: e.target.value })) : setDef((p) => ({ ...p, photoEndNumber: e.target.value }))}
                  placeholder="—"
                  className={inputCls + " font-mono"}
                />
              </div>
            )}
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Description</label>
            <input
              value={activeTab === "inventory" ? inv.description : def.description}
              onChange={(e) => activeTab === "inventory" ? setInv((p) => ({ ...p, description: e.target.value })) : setDef((p) => ({ ...p, description: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter") handleSubmit(); }}
              placeholder="Describe the photo subject…"
              className={inputCls}
            />
          </div>

          {/* Location + Looking */}
          {!isNC && !(activeTab === "defect" ? hiddenColumns?.defLocation : hiddenColumns?.invLocation) && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Location</label>
              <input
                value={activeTab === "inventory" ? inv.location : def.location}
                onChange={(e) => activeTab === "inventory" ? setInv((p) => ({ ...p, location: e.target.value })) : setDef((p) => ({ ...p, location: e.target.value }))}
                placeholder="—"
                className={inputCls}
              />
            </div>
          )}
          {!(activeTab === "defect" ? hiddenColumns?.defLooking : hiddenColumns?.invLooking) && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Looking</label>
              <input
                value={activeTab === "inventory" ? inv.looking : def.looking}
                onChange={(e) => activeTab === "inventory" ? setInv((p) => ({ ...p, looking: e.target.value })) : setDef((p) => ({ ...p, looking: e.target.value }))}
                placeholder="—"
                className={inputCls}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} className="gap-2">
            <Plus className="h-4 w-4" />
            Add Row
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main editor ──────────────────────────────────────────────────────────────
export default function PhotoLogEditor() {
  const [, params] = useRoute("/logs/:id");
  const [, setLocation] = useLocation();
  const logId = parseInt(params?.id || "0", 10);
  const isTempLog = isTempId(logId);
  const queryClient = useQueryClient();

  const { data: log, isLoading: logLoading } = useGetPhotoLog(logId, {
    query: {
      enabled: !!logId,
      staleTime: isTempLog ? Infinity : 1000 * 60 * 5,
      retry: isTempLog ? false : 1,
      queryKey: getGetPhotoLogQueryKey(logId),
    },
  });
  const { data: entries, isLoading: entriesLoading } = useListPhotoEntries(logId, {
    query: {
      enabled: !!logId,
      staleTime: isTempLog ? Infinity : 1000 * 60 * 5,
      retry: isTempLog ? false : 1,
      queryKey: getListPhotoEntriesQueryKey(logId),
    },
  });
  const { data: summary } = useGetPhotoLogSummary(logId, {
    query: {
      enabled: !!logId && !isTempLog,
      queryKey: getGetPhotoLogSummaryQueryKey(logId),
    },
  });

  const updateLog = useUpdatePhotoLog();
  const createEntry = useCreatePhotoEntry();
  const reorderEntries = useReorderPhotoEntries();
  const updateEntry = useUpdatePhotoEntry();

  const isNC = log?.state === "NC";
  const isTxNstm = log?.state === "TX - NSTM";

  const [activeTab, setActiveTab] = useState<"inventory" | "defect">("inventory");
  const filteredEntries = entries?.filter((e) => (e.entryType ?? "inventory") === activeTab);

  const [mapOpen, setMapOpen] = useState(false);
  const [highlightedEntryId, setHighlightedEntryId] = useState<number | null>(null);

  const gpsEntries = useMemo<MapEntry[]>(
    () =>
      (entries || [])
        .filter((e) => e.gpsLat != null && e.gpsLon != null)
        .map((e) => ({
          id: e.id,
          gpsLat: e.gpsLat as number,
          gpsLon: e.gpsLon as number,
          gpsAccuracyFt: e.gpsAccuracyFt,
          description: e.description,
          category: e.category,
          photoNumber: e.photoNumber,
          entryType: e.entryType,
        })),
    [entries]
  );

  const handlePinClick = (entryId: number) => {
    const entry = (entries || []).find((e) => e.id === entryId);
    if (!entry) return;
    const tab = (entry.entryType ?? "inventory") as "inventory" | "defect";
    if (tab !== activeTab) setActiveTab(tab);
    setHighlightedEntryId(entryId);
    setTimeout(() => {
      const row = document.querySelector(`[data-entry-id="${entryId}"]`);
      row?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  // Category options and FUA label for defect tab — pulled from the log's template definition
  const defectCategoryOptions = useMemo(() => {
    const state = log?.state;
    if (!state) return new Map<string, number>();
    const map = new Map<string, number>();
    for (const e of getTemplateEntries(state)) {
      if ((e.entryType ?? "inventory") === "defect" && e.category && e.sortOrder != null) {
        if (!map.has(e.category)) map.set(e.category, e.sortOrder);
      }
    }
    return map;
  }, [log?.state]);

  // All available defect categories: template-defined + any custom ones already in existing rows
  const allDefectCategories = useMemo(() => {
    const all = new Map(defectCategoryOptions);
    for (const e of (entries || [])) {
      if ((e.entryType ?? "inventory") === "defect" && e.category && !all.has(e.category)) {
        all.set(e.category, e.dso ?? 9999);
      }
    }
    return all;
  }, [defectCategoryOptions, entries]);

  const [addRowOpen, setAddRowOpen] = useState(false);

  const handleAddDefectRow = (form: { fua: boolean; photoNumber: string; photoEndNumber: string; category: string; location: string; description: string; looking: string }) => {
    const rangeErr = validatePhotoRange(form.photoNumber, form.photoEndNumber);
    if (rangeErr) { alert(rangeErr); return; }
    const cat = form.category.trim();
    const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
    const dso = cat ? allDefectCategories.get(cat) : undefined;
    const tempEntryId = makeTempId();
    const entryData = {
      sortOrder: maxSort + 1,
      entryType: "defect" as const,
      ...(cat ? { category: cat } : {}),
      ...(form.fua ? { fua: true } : {}),
      ...(form.photoNumber ? { photoNumber: form.photoNumber } : {}),
      ...(form.photoEndNumber ? { photoEndNumber: form.photoEndNumber } : {}),
      ...(form.location ? { location: form.location } : {}),
      ...(form.description ? { description: form.description } : {}),
      ...(form.looking ? { looking: form.looking } : {}),
      ...(dso != null ? { dso } : {}),
    };
    queryClient.setQueryData(getListPhotoEntriesQueryKey(logId), (old: any[] | undefined) => [
      ...(old || []),
      { id: tempEntryId, logId, ...entryData, photoNumber: entryData.photoNumber ?? null, category: entryData.category ?? null, description: entryData.description ?? null, looking: entryData.looking ?? null, location: entryData.location ?? null, fua: entryData.fua ?? null, dso: entryData.dso ?? null, isRequired: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ]);

    if (!navigator.onLine || isTempLog) {
      enqueue({ opId: makeOpId(), type: "createEntry", tempEntryId, logId, entryData, createdAt: Date.now() });
      return;
    }
    createEntry.mutate({ logId, data: entryData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
      onError: () => {
        enqueue({ opId: makeOpId(), type: "createEntry", tempEntryId, logId, entryData, createdAt: Date.now() });
      },
    });
  };

  const fuaLabel = useMemo(() => {
    const state = log?.state;
    if (!state) return "FUA?";
    return getTemplateList().find((t) => t.id === state)?.fuaLabel ?? "FUA?";
  }, [log?.state]);

  const hiddenColumns = useMemo((): ColumnVisibility | undefined => {
    const state = log?.state;
    if (!state) return undefined;
    return getTemplateList().find((t) => t.id === state)?.hiddenColumns;
  }, [log?.state]);

  const handleAddInventoryRow = (form: { photoNumber: string; photoEndNumber: string; category: string; location: string; description: string; looking: string }) => {
    const rangeErr = validatePhotoRange(form.photoNumber, form.photoEndNumber);
    if (rangeErr) { alert(rangeErr); return; }
    const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
    const tempEntryId = makeTempId();
    const entryData = {
      sortOrder: maxSort + 1,
      entryType: "inventory" as const,
      ...(form.category ? { category: form.category } : {}),
      ...(form.photoNumber ? { photoNumber: form.photoNumber } : {}),
      ...(form.photoEndNumber ? { photoEndNumber: form.photoEndNumber } : {}),
      ...(form.location ? { location: form.location } : {}),
      ...(form.description ? { description: form.description } : {}),
      ...(form.looking ? { looking: form.looking } : {}),
    };
    queryClient.setQueryData(getListPhotoEntriesQueryKey(logId), (old: any[] | undefined) => [
      ...(old || []),
      { id: tempEntryId, logId, ...entryData, photoNumber: entryData.photoNumber ?? null, photoEndNumber: (entryData as any).photoEndNumber ?? null, category: entryData.category ?? null, description: entryData.description ?? null, looking: entryData.looking ?? null, location: entryData.location ?? null, fua: null, dso: null, isRequired: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ]);

    if (!navigator.onLine || isTempLog) {
      enqueue({ opId: makeOpId(), type: "createEntry", tempEntryId, logId, entryData, createdAt: Date.now() });
      return;
    }
    createEntry.mutate({ logId, data: entryData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
      onError: () => {
        enqueue({ opId: makeOpId(), type: "createEntry", tempEntryId, logId, entryData, createdAt: Date.now() });
      },
    });
  };

  // Copy a row (all fields except photo number)
  const handleCopyRow = (entry: any) => {
    const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
    createEntry.mutate({
      logId,
      data: {
        sortOrder: maxSort + 1,
        entryType: entry.entryType ?? "inventory",
        ...(entry.category ? { category: entry.category } : {}),
        ...(entry.location ? { location: entry.location } : {}),
        ...(entry.description ? { description: entry.description } : {}),
        ...(entry.looking ? { looking: entry.looking } : {}),
        ...(entry.dso != null ? { dso: entry.dso } : {}),
        ...(entry.fua ? { fua: entry.fua } : {}),
        ...(entry.isRequired ? { isRequired: entry.isRequired } : {}),
      },
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
    });
  };

  // PDF / Excel import state
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const xlsxInputRef = useRef<HTMLInputElement>(null);
  const [pdfParsing, setPdfParsing] = useState(false);
  const [xlsxParsing, setXlsxParsing] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [pdfApplying, setPdfApplying] = useState(false);

  const handlePdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setPdfParsing(true);
    try {
      const parsed = await parsePdfPhotoLog(file);
      const rows = buildImportRows(parsed, entries || []);
      setImportRows(rows);
      setPdfDialogOpen(true);
    } catch (err) {
      console.error("PDF parse error", err);
      alert("Failed to parse PDF. Make sure it is a valid TxDOT photo log PDF.");
    } finally {
      setPdfParsing(false);
    }
  };

  const handleXlsxFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setXlsxParsing(true);
    try {
      const parsed = await parseXlsxPhotoLog(file);
      const rows = buildImportRows(parsed, entries || []);
      // For Excel, preserve the extra fields on the row so handleApplyImport can write them
      const enriched = rows.map((r, i) => ({
        ...r,
        category: (parsed[i] as any)?.category,
        dso: (parsed[i] as any)?.dso,
        entryType: (parsed[i] as any)?.entryType ?? r.entryType,
      }));
      setImportRows(enriched);
      setPdfDialogOpen(true);
    } catch (err) {
      console.error("XLSX parse error", err);
      alert(err instanceof Error ? err.message : "Failed to parse Excel file.");
    } finally {
      setXlsxParsing(false);
    }
  };

  const handleToggleImportRow = (idx: number) => {
    setImportRows((prev) => prev.map((r, i) => i === idx ? { ...r, included: !r.included } : r));
  };

  const handleToggleAllImportRows = (val: boolean) => {
    setImportRows((prev) => prev.map((r) => ({ ...r, included: val })));
  };

  const handleRowMatchChange = (idx: number, entryId: number | null) => {
    setImportRows((prev) => prev.map((r, i) => {
      if (i !== idx) return r;
      if (!entryId) return { ...r, matchedEntryId: null, matchedDesc: "", entryType: "defect" as const };
      const entry = (entries || []).find((e) => e.id === entryId);
      return { ...r, matchedEntryId: entryId, matchedDesc: entry?.description || "", entryType: "inventory" as const };
    }));
  };

  const handleRowTypeChange = (idx: number, type: "inventory" | "defect") => {
    setImportRows((prev) => prev.map((r, i) => i === idx ? { ...r, entryType: type } : r));
  };

  const handleSetAllNewType = (type: "inventory" | "defect") => {
    setImportRows((prev) => prev.map((r) =>
      r.matchedEntryId === null && (r.description || r.photoNumber) ? { ...r, entryType: type } : r
    ));
  };

  const handleApplyImport = async () => {
    setPdfApplying(true);
    const included = importRows.filter((r) => r.included);
    const toUpdate = included.filter((r) => r.matchedEntryId !== null);
    const toCreate = included.filter((r) => r.matchedEntryId === null && (r.description || r.photoNumber));
    try {
      for (const row of toUpdate) {
        await new Promise<void>((resolve, reject) =>
          updateEntry.mutate(
            {
              logId,
              id: row.matchedEntryId!,
              data: {
                ...(row.photoNumber ? { photoNumber: row.photoNumber } : {}),
                ...(row.photoEndNumber ? { photoEndNumber: row.photoEndNumber } : {}),
                ...(row.location ? { location: row.location } : {}),
                ...(row.looking ? { looking: row.looking } : {}),
                ...(row.fpdFlag ? { isRequired: true } : {}),
                ...((row as any).category ? { category: (row as any).category } : {}),
                ...((row as any).dso != null ? { dso: (row as any).dso } : {}),
              },
            },
            { onSuccess: () => resolve(), onError: (err) => reject(err) }
          )
        );
      }
      const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
      for (let i = 0; i < toCreate.length; i++) {
        const row = toCreate[i];
        await new Promise<void>((resolve, reject) =>
          createEntry.mutate(
            {
              logId,
              data: {
                sortOrder: maxSort + i + 1,
                entryType: row.entryType ?? "defect",
                ...(row.photoNumber ? { photoNumber: row.photoNumber } : {}),
                ...(row.photoEndNumber ? { photoEndNumber: row.photoEndNumber } : {}),
                ...(row.location ? { location: row.location } : {}),
                ...(row.looking ? { looking: row.looking } : {}),
                ...(row.description ? { description: row.description } : {}),
                isRequired: row.fpdFlag,
                ...((row as any).category ? { category: (row as any).category } : {}),
                ...((row as any).dso != null ? { dso: (row as any).dso } : {}),
              },
            },
            { onSuccess: () => resolve(), onError: (err) => reject(err) }
          )
        );
      }
      queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
      queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      setPdfDialogOpen(false);
      setImportRows([]);
    } catch {
      alert("Import failed. Please try again.");
    } finally {
      setPdfApplying(false);
    }
  };

  // Input method — persisted to localStorage
  const [inputMethod, setInputMethod] = useState<"digital" | "device">(
    () => (localStorage.getItem("photo-log:inputMethod") as "digital" | "device") ?? "digital"
  );
  const handleInputMethodChange = (checked: boolean) => {
    const next = checked ? "device" : "digital";
    setInputMethod(next);
    localStorage.setItem("photo-log:inputMethod", next);
  };

  // Photo counter state — currentPhoto is session-local; prefix and pad are per-log (persisted to server)
  const [firstPhoto, setFirstPhoto] = useState("");
  const [currentPhoto, setCurrentPhoto] = useState(
    () => localStorage.getItem("photo-log:currentPhoto") ?? ""
  );
  const [lastPhoto, setLastPhoto] = useState("");
  const [photoPrefix, setPhotoPrefix] = useState("");
  const [photoPad, setPhotoPad] = useState(3);

  // Seed prefix/pad from the log once it loads; re-seed if the log id changes (different log)
  useEffect(() => {
    if (!log) return;
    setPhotoPrefix(log.photoPrefix ?? "");
    setPhotoPad(log.photoPad ?? 3);
  }, [log?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCurrentPhotoChange = (v: string) => {
    setCurrentPhoto(v);
    localStorage.setItem("photo-log:currentPhoto", v);
  };
  const handlePhotoPrefixChange = (v: string) => {
    setPhotoPrefix(v);
    handleUpdateLog("photoPrefix", v);
  };
  const handlePhotoPadChange = (v: number) => {
    setPhotoPad(v);
    handleUpdateLog("photoPad", v);
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !entries || active.id === over.id) return;
    const oldIndex = entries.findIndex((i) => i.id === active.id);
    const newIndex = entries.findIndex((i) => i.id === over.id);
    const newArray = arrayMove(entries, oldIndex, newIndex);
    queryClient.setQueryData(getListPhotoEntriesQueryKey(logId), newArray);
    if (!isTempLog) {
      reorderEntries.mutate(
        { logId, data: { entries: newArray.map((e, i) => ({ id: e.id, sortOrder: i })) } },
        { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }) }
      );
    }
  };

  const handleAutoFillPhotoNum = (entryId: number) => {
    if (!currentPhoto.trim()) return;
    const num = parseInt(currentPhoto, 10);
    const padded = isNaN(num) ? currentPhoto : String(num).padStart(photoPad, "0");
    updateEntry.mutate(
      { logId, id: entryId, data: { photoNumber: padded } },
      { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }) }
    );
    setCurrentPhoto(isNaN(num) ? currentPhoto : String(num + 1));
  };

  // Redirect to real log URL after offline sync completes
  useEffect(() => {
    if (!isTempLog) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { logIdMap: Record<string, number> };
      const realId = detail.logIdMap?.[String(logId)];
      if (realId) setLocation(`/logs/${realId}`);
    };
    window.addEventListener("offline-sync-complete", handler);
    return () => window.removeEventListener("offline-sync-complete", handler);
  }, [isTempLog, logId, setLocation]);

  if (logLoading) return <div className="p-8 text-center text-muted-foreground">Loading...</div>;
  if (!log) return <div className="p-8 text-center text-destructive">Log not found</div>;

  const handleUpdateLog = (field: string, value: any) => {
    if (isTempLog) {
      queryClient.setQueryData(getGetPhotoLogQueryKey(logId), (old: any) => old ? { ...old, [field]: value } : old);
      queryClient.setQueryData(getListPhotoLogsQueryKey(), (old: any[] | undefined) =>
        old?.map((l: any) => l.id === logId ? { ...l, [field]: value } : l)
      );
      return;
    }
    updateLog.mutate({ id: logId, data: { [field]: value } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetPhotoLogQueryKey(logId) }),
    });
  };

  const handleAddRow = () => {
    const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
    createEntry.mutate({ logId, data: { sortOrder: maxSort + 1, entryType: activeTab } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
    });
  };

  const handleAddToGroup = (category: string) => {
    const maxSort = entries?.length ? Math.max(...entries.map((e) => e.sortOrder)) : 0;
    createEntry.mutate({ logId, data: { sortOrder: maxSort + 1, entryType: activeTab, category } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(logId) });
      },
    });
  };

  const entryIds = filteredEntries?.map((e) => e.id) ?? [];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <header className="border-b bg-card px-3 py-2 sm:px-6 sm:py-4 flex items-center justify-between gap-2 sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <Link href="/" className="text-muted-foreground hover:text-foreground text-sm font-medium transition-colors whitespace-nowrap shrink-0">
            ← Dashboard
          </Link>
          <div className="h-4 w-px bg-border shrink-0" />
          <InlineEdit
            value={log.title || ""}
            onSave={(v) => handleUpdateLog("title", v)}
            placeholder="Untitled Log"
            className="text-base sm:text-lg font-bold min-w-0"
          />
          {isTempLog && (
            <Badge variant="outline" className="text-xs text-amber-600 border-amber-400 gap-1 shrink-0">
              <span>⟳</span> pending sync
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {summary && (
            <div className="hidden sm:flex gap-4 text-sm mr-4 text-muted-foreground">
              <span>Total: <strong className="text-foreground">{summary.totalEntries}</strong></span>
              {!isNC && <span>{isTxNstm ? "FPD" : "Req"}: <strong className="text-foreground">{summary.requiredCount}</strong></span>}
            </div>
          )}
          <Link href={`/logs/${logId}/rename`} className="hidden sm:inline-flex">
            <Button variant="outline" size="sm" className="gap-2">
              <FileEdit className="h-4 w-4" /> Rename Files
            </Button>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="hidden sm:inline-flex gap-2" disabled={pdfParsing || xlsxParsing}>
                {(pdfParsing || xlsxParsing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Import
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => pdfInputRef.current?.click()}>
                <FileText className="h-4 w-4 mr-2 opacity-70" />
                Import PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => xlsxInputRef.current?.click()}>
                <FileSpreadsheet className="h-4 w-4 mr-2 opacity-70" />
                Import Excel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="default" size="sm" className="gap-2">
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Export</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => exportPhotoLogToPDF(log, entries || [], { hiddenColumns, fuaLabel, isNC })}>
                <FileText className="h-4 w-4 mr-2 opacity-70" />
                Export PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportPhotoLogToXlsx(log, entries || [])}>
                <FileSpreadsheet className="h-4 w-4 mr-2 opacity-70" />
                Export Excel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handlePdfFileChange}
      />
      <input
        ref={xlsxInputRef}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={handleXlsxFileChange}
      />

      <main className="flex-1 p-3 sm:p-6 flex flex-col gap-4 max-w-[1400px] mx-auto w-full">
        {/* Inspection info */}
        <Card className="shadow-xs border-primary/20">
          <div className="px-4 pt-3 pb-0">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspection Info</span>
          </div>
          <CardContent className="p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <HeaderField label="Structure ID" value={log.structureId || ""} onSave={(v) => handleUpdateLog("structureId", v)} />
              <HeaderField label="Date" value={log.date || ""} onSave={(v) => handleUpdateLog("date", v)} />
              <HeaderField label="Team" value={log.team || ""} onSave={(v) => handleUpdateLog("team", v)} />

              {isNC ? (
                <>
                  <HeaderDropdown
                    label="Orientation"
                    value={log.orientation || ""}
                    options={DIRECTION_OPTIONS}
                    onSave={(v) => handleUpdateLog("orientation", v)}
                  />
                  <HeaderDropdown
                    label="Flow Direction"
                    value={log.flowDirection || ""}
                    options={DIRECTION_OPTIONS}
                    onSave={(v) => handleUpdateLog("flowDirection", v)}
                  />
                </>
              ) : (
                <>
                  <HeaderField label="Orientation" value={log.orientation || ""} onSave={(v) => handleUpdateLog("orientation", v)} />
                  <HeaderField label="Upstream" value={log.upstream || ""} onSave={(v) => handleUpdateLog("upstream", v)} />
                </>
              )}
            </div>

          </CardContent>
        </Card>

        {/* Input method selector */}
        <Card className="shadow-xs border-primary/20">
          <CardContent className="p-3 flex items-center gap-6 flex-wrap">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Input Method</span>
            <div className="flex items-center gap-4">
              <div className={`flex items-center gap-1.5 text-sm transition-colors ${inputMethod === "digital" ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                <Monitor className="h-4 w-4" />
                Digital Camera
              </div>
              <Switch
                id="input-method-switch"
                checked={inputMethod === "device"}
                onCheckedChange={handleInputMethodChange}
              />
              <Label htmlFor="input-method-switch" className={`flex items-center gap-1.5 text-sm cursor-pointer transition-colors ${inputMethod === "device" ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                <Smartphone className="h-4 w-4" />
                Device Gallery
              </Label>
            </div>
            {inputMethod === "device" && (
              <p className="text-xs text-muted-foreground ml-auto italic">Tap a row's gallery button to choose and upload photos from your device</p>
            )}
            {inputMethod === "digital" && (
              <p className="text-xs text-muted-foreground ml-auto italic">Enter photo file numbers manually or use the counter below</p>
            )}
          </CardContent>
        </Card>

        {/* Photo counter — only in digital mode */}
        {inputMethod === "digital" && (
        <PhotoCounter
          prefix={photoPrefix}
          pad={photoPad}
          first={firstPhoto}
          current={currentPhoto}
          last={lastPhoto}
          onPrefixChange={handlePhotoPrefixChange}
          onPadChange={handlePhotoPadChange}
          onFirstChange={setFirstPhoto}
          onCurrentChange={handleCurrentPhotoChange}
          onLastChange={setLastPhoto}
        />
        )}

        {/* Photo table */}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <Card className="flex-1 flex flex-col overflow-hidden shadow-xs border-primary/20">
            {/* Tab bar */}
            <div className="flex items-center border-b bg-muted/20">
              {(["inventory", "defect"] as const).map((tab) => {
                const count = entries?.filter((e) => (e.entryType ?? "inventory") === tab).length ?? 0;
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                      isActive
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
                    }`}
                  >
                    {tab === "inventory" ? "Inventory Photos" : "Defect Photos"}
                    <span className={`text-xs rounded-full px-1.5 py-0.5 min-w-[1.25rem] text-center ${
                      isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                    }`}>{count}</span>
                  </button>
                );
              })}
              <div className="ml-auto flex items-center gap-1 pr-2">
                {gpsEntries.length > 0 && (
                  <Button
                    size="sm"
                    variant={mapOpen ? "secondary" : "ghost"}
                    className="gap-1.5"
                    onClick={() => setMapOpen((o) => !o)}
                    title={mapOpen ? "Hide map" : `Show map (${gpsEntries.length} GPS pin${gpsEntries.length === 1 ? "" : "s"})`}
                  >
                    <MapIcon className="h-4 w-4" />
                    <span className="hidden sm:inline">Map</span>
                    <span className="ml-0.5 text-xs rounded-full bg-primary/10 text-primary px-1.5 py-0.5 tabular-nums">{gpsEntries.length}</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-primary hover:text-primary/80 hover:bg-primary/5"
                  onClick={() => setAddRowOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Add Row</span>
                  <span className="sm:hidden">Add</span>
                </Button>
              </div>
            </div>

            {/* Map panel */}
            {mapOpen && (
              <div className="border-b border-border/60">
                <div className="relative" style={{ height: 320 }}>
                  <DefectMapPanel
                    entries={gpsEntries}
                    highlightedEntryId={highlightedEntryId}
                    onPinClick={handlePinClick}
                  />
                  <button
                    onClick={() => setMapOpen(false)}
                    className="absolute top-2 right-2 z-[1000] flex items-center justify-center h-6 w-6 rounded bg-white/90 shadow hover:bg-white text-muted-foreground hover:text-foreground transition-colors"
                    title="Close map"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="px-3 py-1.5 flex items-center gap-3 text-[11px] text-muted-foreground bg-muted/20">
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-blue-500 border border-blue-600" /> Inventory</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-orange-500 border border-orange-600" /> Defect</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 border border-red-600" /> Selected</span>
                  <span className="ml-auto italic">{gpsEntries.length} pin{gpsEntries.length === 1 ? "" : "s"} · Click a pin to highlight its row</span>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-auto">
              <Table>
                <TableHeader className="hidden sm:table-header-group bg-card sticky top-0 z-10 shadow-sm">
                  <TableRow>
                    {activeTab === "defect" && !hiddenColumns?.defFua && <TableHead className="w-14 text-center">{fuaLabel}</TableHead>}
                    <TableHead className="w-8" />
                    <TableHead className="w-24">Photo # (Start)</TableHead>
                    {!hiddenColumns?.photoEnd && <TableHead className="w-24">Photo # (End)</TableHead>}
                    {activeTab === "defect" && <TableHead className="w-44">Category</TableHead>}
                    {!isNC && !(activeTab === "defect" ? hiddenColumns?.defLocation : hiddenColumns?.invLocation) && <TableHead className="w-40">Location</TableHead>}
                    <TableHead>Description</TableHead>
                    {!(activeTab === "defect" ? hiddenColumns?.defLooking : hiddenColumns?.invLooking) && (
                      isNC
                        ? <TableHead className="w-48">Looking</TableHead>
                        : <TableHead className="w-40">Looking</TableHead>
                    )}
                    {!(activeTab === "defect" ? hiddenColumns?.defRepairCategory : hiddenColumns?.invRepairCategory) && (
                      <TableHead className="w-20 text-xs">Repair Cat.</TableHead>
                    )}
                    {!(activeTab === "defect" ? hiddenColumns?.defCommentStatus : hiddenColumns?.invCommentStatus) && (
                      <TableHead className="w-28 text-xs">Comment Status</TableHead>
                    )}
                    {!(activeTab === "defect" ? hiddenColumns?.defReportFlag : hiddenColumns?.invReportFlag) && (
                      <TableHead className="w-20 text-xs">Report Flag</TableHead>
                    )}
                    <TableHead className="w-20" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entriesLoading ? (
                    <TableRow><TableCell colSpan={7} className="text-center py-8">Loading...</TableCell></TableRow>
                  ) : !filteredEntries || filteredEntries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                        <div className="flex flex-col items-center gap-2">
                          <p className="text-sm italic">
                            {activeTab === "inventory"
                              ? "No inventory photos yet. Add rows or create from a template."
                              : "No defect photos recorded yet. Fill in the row above and click \"Add Defect Row\"."}
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <SortableContext items={entryIds} strategy={verticalListSortingStrategy}>
                      <GroupedRows
                        entries={filteredEntries}
                        logId={logId}
                        isNC={isNC}
                        isDefect={activeTab === "defect"}
                        defectCategoryOptions={allDefectCategories}
                        fuaLabel={fuaLabel}
                        hiddenColumns={hiddenColumns}
                        onAutoFillPhotoNum={handleAutoFillPhotoNum}
                        onAddToGroup={handleAddToGroup}
                        onCopyRow={handleCopyRow}
                        inputMethod={inputMethod}
                        highlightedEntryId={highlightedEntryId}
                      />
                    </SortableContext>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </DndContext>
      </main>

      <PdfImportDialog
        open={pdfDialogOpen}
        onClose={() => { setPdfDialogOpen(false); setImportRows([]); }}
        rows={importRows}
        availableEntries={entries || []}
        onToggle={handleToggleImportRow}
        onToggleAll={handleToggleAllImportRows}
        onRowMatchChange={handleRowMatchChange}
        onTypeChange={handleRowTypeChange}
        onSetAllNewType={handleSetAllNewType}
        onApply={handleApplyImport}
        applying={pdfApplying}
      />

      <AddRowDialog
        open={addRowOpen}
        onClose={() => setAddRowOpen(false)}
        activeTab={activeTab}
        isNC={isNC}
        hiddenColumns={hiddenColumns}
        fuaLabel={fuaLabel}
        allDefectCategories={allDefectCategories}
        onAddInventory={(form) => handleAddInventoryRow(form)}
        onAddDefect={(form) => handleAddDefectRow(form)}
      />
    </div>
  );
}

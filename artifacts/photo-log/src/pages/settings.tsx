import React, { useState, useEffect, useCallback, useRef } from "react";
import { logout as logoutSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Save, Check, GripVertical, ChevronDown, ChevronRight, ChevronUp, EyeOff, Pencil, Copy, X, Loader2, Download, Upload } from "lucide-react";
import AppNav from "@/components/app-nav";
import {
  useCreateTemplate,
  useUpdateTemplate,
  useDeleteTemplate,
  useReplaceTemplateEntries,
  getListTemplatesQueryKey,
  useUploadWordTemplate,
  useDeleteWordTemplate,
} from "@workspace/api-client-react";
import { downloadSampleWordTemplate } from "@/lib/word-export";
import type { Template, TemplateEntry } from "@workspace/api-client-react";
import { useTemplates } from "@/lib/use-templates";
import type { ColumnVisibility } from "@/lib/template-store";
import { useQueryClient } from "@tanstack/react-query";
import { exportTemplateToXlsx, importTemplateFromXlsx, type ImportedTemplate } from "@/lib/template-excel";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// ── Row type used locally in the editor ───────────────────────────────────────
export interface NcTemplateEntry {
  category: string;
  description: string;
  looking?: string;
  location?: string;
  sortOrder?: number;
  entryType?: "inventory" | "defect";
  fua?: boolean;
  isRequired?: boolean;
  repairCategory?: string;
  commentStatus?: string;
  reportFlag?: boolean;
}

type TaggedRow = NcTemplateEntry & { _id: string };
let _idCounter = 0;
const tagRows = (rows: NcTemplateEntry[]): TaggedRow[] =>
  rows.map((r) => ({ ...r, _id: `row-${_idCounter++}` }));

function entryToRow(e: TemplateEntry): NcTemplateEntry {
  return {
    category: e.category ?? "",
    description: e.description ?? "",
    looking: e.looking ?? undefined,
    location: e.location ?? undefined,
    sortOrder: e.dso ?? undefined,
    entryType: (e.entryType as "inventory" | "defect") ?? "inventory",
    fua: e.fua ?? undefined,
    isRequired: e.isRequired ?? undefined,
    repairCategory: e.repairCategory ?? undefined,
    commentStatus: e.commentStatus ?? undefined,
    reportFlag: e.reportFlag ?? undefined,
  };
}

// ── Sortable row ──────────────────────────────────────────────────────────────
function SortableTemplateRow({
  row, index, onUpdate, onDelete, activeTab, hiddenColumns,
}: {
  row: TaggedRow;
  index: number;
  onUpdate: (id: string, field: keyof NcTemplateEntry, value: any) => void;
  onDelete: (id: string) => void;
  activeTab: "inventory" | "defect";
  hiddenColumns: ColumnVisibility;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row._id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  const dragCell = (
    <TableCell className="w-8 p-0 pl-1">
      <button {...attributes} {...listeners}
        className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground p-1.5 touch-none"
        tabIndex={-1}
      >
        <GripVertical className="h-4 w-4" />
      </button>
    </TableCell>
  );

  const numCell = (
    <TableCell className="pl-1 text-center text-xs text-muted-foreground w-8">{index + 1}</TableCell>
  );

  const dsoCell = (
    <TableCell className="p-1 w-20">
      <Input
        type="number" min={1}
        value={row.sortOrder ?? ""}
        onChange={(e) => onUpdate(row._id, "sortOrder", e.target.value === "" ? undefined : (parseInt(e.target.value, 10) || undefined))}
        className="h-7 text-sm text-center font-mono w-full"
        placeholder="—"
      />
    </TableCell>
  );

  const deleteCell = (
    <TableCell className="pr-3 w-10">
      <button onClick={() => onDelete(row._id)}
        className="opacity-40 hover:opacity-100 text-muted-foreground hover:text-destructive transition-all p-1 rounded"
        title="Delete row"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </TableCell>
  );

  if (activeTab === "defect") {
    return (
      <TableRow ref={setNodeRef} style={style} className="group">
        {dragCell}
        {numCell}
        {!hiddenColumns.defFua && (
          <TableCell className="p-1 w-12 text-center">
            <input
              type="checkbox"
              checked={!!row.fua}
              onChange={(e) => onUpdate(row._id, "fua", e.target.checked)}
              className="h-4 w-4 rounded accent-primary cursor-pointer"
            />
          </TableCell>
        )}
        {dsoCell}
        <TableCell className="p-1">
          <CategoryInput value={row.category} onCommit={(v) => onUpdate(row._id, "category", v)} />
        </TableCell>
        {!hiddenColumns.defLocation && (
          <TableCell className="p-1">
            <Input value={row.location ?? ""} onChange={(e) => onUpdate(row._id, "location", e.target.value)} className="h-7 text-sm" placeholder="Location…" />
          </TableCell>
        )}
        {!hiddenColumns.defLooking && (
          <TableCell className="p-1">
            <Input value={row.looking ?? ""} onChange={(e) => onUpdate(row._id, "looking", e.target.value)} className="h-7 text-sm" placeholder="Looking…" />
          </TableCell>
        )}
        <TableCell className="p-1">
          <Input value={row.description} onChange={(e) => onUpdate(row._id, "description", e.target.value)} className="h-7 text-sm" placeholder="Description" />
        </TableCell>
        {!hiddenColumns.defRepairCategory && (
          <TableCell className="p-1 w-28">
            <select
              value={row.repairCategory ?? ""}
              onChange={(e) => onUpdate(row._id, "repairCategory", e.target.value || undefined)}
              className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">—</option>
              <option value="CX">CX</option>
              <option value="PX">PX</option>
              <option value="FX">FX</option>
            </select>
          </TableCell>
        )}
        {!hiddenColumns.defCommentStatus && (
          <TableCell className="p-1 w-28">
            <select
              value={row.commentStatus ?? ""}
              onChange={(e) => onUpdate(row._id, "commentStatus", e.target.value || undefined)}
              className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">—</option>
              <option value="New">New</option>
              <option value="Updated">Updated</option>
              <option value="No change">No change</option>
            </select>
          </TableCell>
        )}
        {!hiddenColumns.defReportFlag && (
          <TableCell className="p-1 w-20">
            <select
              value={row.reportFlag == null ? "" : row.reportFlag ? "Yes" : "No"}
              onChange={(e) => onUpdate(row._id, "reportFlag", e.target.value === "" ? undefined : e.target.value === "Yes")}
              className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">—</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </TableCell>
        )}
        {deleteCell}
      </TableRow>
    );
  }

  return (
    <TableRow ref={setNodeRef} style={style} className="group">
      {dragCell}
      {numCell}
      {dsoCell}
      <TableCell className="p-1">
        <CategoryInput value={row.category} onCommit={(v) => onUpdate(row._id, "category", v)} />
      </TableCell>
      <TableCell className="p-1">
        <Input value={row.description} onChange={(e) => onUpdate(row._id, "description", e.target.value)} className="h-7 text-sm" placeholder="Description" />
      </TableCell>
      {!hiddenColumns.invLooking && (
        <TableCell className="p-1">
          <Input value={row.looking ?? ""} onChange={(e) => onUpdate(row._id, "looking", e.target.value)} className="h-7 text-sm" placeholder="Looking…" />
        </TableCell>
      )}
      {!hiddenColumns.invLocation && (
        <TableCell className="p-1">
          <Input value={row.location ?? ""} onChange={(e) => onUpdate(row._id, "location", e.target.value)} className="h-7 text-sm" placeholder="Location…" />
        </TableCell>
      )}
      <TableCell className="p-1 w-12 text-center">
        <input
          type="checkbox"
          checked={!!row.isRequired}
          onChange={(e) => onUpdate(row._id, "isRequired", e.target.checked)}
          className="h-4 w-4 rounded accent-primary cursor-pointer"
          title="Required — this photo must be taken"
        />
      </TableCell>
      {!hiddenColumns.invRepairCategory && (
        <TableCell className="p-1 w-28">
          <select
            value={row.repairCategory ?? ""}
            onChange={(e) => onUpdate(row._id, "repairCategory", e.target.value || undefined)}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            <option value="CX">CX</option>
            <option value="PX">PX</option>
            <option value="FX">FX</option>
          </select>
        </TableCell>
      )}
      {!hiddenColumns.invCommentStatus && (
        <TableCell className="p-1 w-28">
          <select
            value={row.commentStatus ?? ""}
            onChange={(e) => onUpdate(row._id, "commentStatus", e.target.value || undefined)}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            <option value="New">New</option>
            <option value="Updated">Updated</option>
            <option value="No change">No change</option>
          </select>
        </TableCell>
      )}
      {!hiddenColumns.invReportFlag && (
        <TableCell className="p-1 w-20">
          <select
            value={row.reportFlag == null ? "" : row.reportFlag ? "Yes" : "No"}
            onChange={(e) => onUpdate(row._id, "reportFlag", e.target.value === "" ? undefined : e.target.value === "Yes")}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
          <option value="">—</option>
          <option value="Yes">Yes</option>
          <option value="No">No</option>
        </select>
        </TableCell>
      )}
      {deleteCell}
    </TableRow>
  );
}

function CategoryInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [local, setLocal] = React.useState(value);
  return (
    <Input
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => onCommit(local)}
      className="h-7 text-sm"
      placeholder="Category"
    />
  );
}

// ── Word Template Section ──────────────────────────────────────────────────────
function WordTemplateSection({
  selectedId,
  selectedTemplate,
}: {
  selectedId: string | null;
  selectedTemplate: Template | null;
}) {
  const queryClient = useQueryClient();
  const uploadMut = useUploadWordTemplate();
  const deleteMut = useDeleteWordTemplate();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const hasTemplate = !!selectedTemplate?.hasWordTemplate;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(",")[1];
      uploadMut.mutate(
        { id: selectedId, data: { base64 } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListTemplatesQueryKey() });
          },
        }
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleClear = () => {
    if (!selectedId) return;
    deleteMut.mutate(
      { id: selectedId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListTemplatesQueryKey() });
        },
      }
    );
  };

  if (!selectedId || !selectedTemplate) return null;

  return (
    <div className="flex flex-col gap-2 border rounded-md p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Word Template</span>
        <span className="text-xs text-muted-foreground">
          {hasTemplate ? "Custom template uploaded" : "Using built-in sample template"}
        </span>
      </div>
      <span className="text-xs text-muted-foreground">
        Upload a .docx file with <code className="font-mono bg-muted px-0.5 rounded">{"{variable}"}</code> placeholders.
        Download the sample to see all available variables.
      </span>
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={() => downloadSampleWordTemplate(selectedTemplate.name)}
        >
          <Download className="h-3.5 w-3.5" />
          Download sample .docx
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadMut.isPending}
        >
          {uploadMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {hasTemplate ? "Replace template" : "Upload .docx template"}
        </Button>
        {hasTemplate && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 text-xs text-destructive hover:text-destructive"
            onClick={handleClear}
            disabled={deleteMut.isPending}
          >
            {deleteMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
            Clear template
          </Button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={handleUpload}
        />
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Settings() {
  const queryClient = useQueryClient();
  const { data: templates, isLoading, isError } = useTemplates();

  const createTemplateMut = useCreateTemplate();
  const updateTemplateMut = useUpdateTemplate();
  const deleteTemplateMut = useDeleteTemplate();
  const replaceEntriesMut = useReplaceTemplateEntries();

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListTemplatesQueryKey() });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rows, setRows] = useState<TaggedRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"inventory" | "defect">("inventory");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const prevSelectedIdRef = useRef<string | null>(null);

  // FUA label editing state
  const [fuaLabelEditing, setFuaLabelEditing] = useState(false);
  const [fuaLabelDraft, setFuaLabelDraft] = useState("");

  // Max photo size (KB) editing state — agency compression target for the field app
  const [maxPhotoSizeDraft, setMaxPhotoSizeDraft] = useState("");

  // Rename state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Copy entries state
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copySourceId, setCopySourceId] = useState<string>("");
  const [copyEntryType, setCopyEntryType] = useState<"inventory" | "defect" | "both">("defect");
  const [copyMode, setCopyMode] = useState<"append" | "replace">("append");

  // Import state
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importParsed, setImportParsed] = useState<ImportedTemplate | null>(null);
  const [importMode, setImportMode] = useState<"new" | "update">("new");
  const [importNewName, setImportNewName] = useState("");
  const [importTargetId, setImportTargetId] = useState<string>("");

  // New template dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSourceId, setCreateSourceId] = useState<string>("__blank__");

  // Auto-select first template once data loads
  useEffect(() => {
    if (templates && templates.length > 0 && !selectedId) {
      setSelectedId(templates[0].id);
    }
  }, [templates, selectedId]);

  // Reload rows when selection changes; preserve tab when only template data refreshes (e.g. after toggling a hidden column)
  useEffect(() => {
    if (!templates || !selectedId) return;
    const idChanged = prevSelectedIdRef.current !== selectedId;
    prevSelectedIdRef.current = selectedId;
    const tpl = templates.find((t) => t.id === selectedId);
    setRows(tagRows((tpl?.entries ?? []).map(entryToRow)));
    if (idChanged) {
      setDirty(false);
      setSaved(false);
      setActiveTab("inventory");
      setCollapsedGroups(new Set());
    }
  }, [selectedId, templates]);

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  const toggleGroup = (cat: string) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const filteredRows = rows.filter((r) => (r.entryType ?? "inventory") === activeTab);
  const filteredIds = filteredRows.map((r) => r._id);

  const updateRow = useCallback((id: string, field: keyof NcTemplateEntry, value: any) => {
    setRows((prev) => prev.map((r) => r._id === id ? { ...r, [field]: value } : r));
    setDirty(true);
    setSaved(false);
  }, []);

  const selectedTemplate = templates?.find((t) => t.id === selectedId);
  const fuaLabel = selectedTemplate?.fuaLabel ?? "FUA?";
  const hiddenColumns: ColumnVisibility = (selectedTemplate?.hiddenColumns as ColumnVisibility) ?? {};

  useEffect(() => {
    setMaxPhotoSizeDraft(
      selectedTemplate?.maxPhotoSizeKb != null ? String(selectedTemplate.maxPhotoSizeKb) : ""
    );
  }, [selectedId, selectedTemplate?.maxPhotoSizeKb]);

  const commitFuaLabel = () => {
    if (!selectedId) return;
    const label = fuaLabelDraft.trim() || "FUA?";
    updateTemplateMut.mutate(
      { id: selectedId, data: { fuaLabel: label } },
      { onSuccess: () => { invalidate(); setFuaLabelEditing(false); } }
    );
  };

  const toggleHiddenColumn = (col: keyof ColumnVisibility) => {
    if (!selectedId || !selectedTemplate) return;
    const current = (selectedTemplate.hiddenColumns as ColumnVisibility) ?? {};
    updateTemplateMut.mutate(
      { id: selectedId, data: { hiddenColumns: { ...current, [col]: !current[col] } } },
      { onSuccess: () => invalidate() }
    );
  };

  const commitMaxPhotoSize = () => {
    if (!selectedId) return;
    const trimmed = maxPhotoSizeDraft.trim();
    const parsed = trimmed === "" ? null : Math.round(Number(trimmed));
    const value = parsed != null && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    if (value === (selectedTemplate?.maxPhotoSizeKb ?? null)) return;
    updateTemplateMut.mutate(
      { id: selectedId, data: { maxPhotoSizeKb: value } },
      { onSuccess: () => invalidate() }
    );
  };

  const commitAspectRatio = (value: string) => {
    if (!selectedId) return;
    const next = value === "" ? null : value;
    if (next === (selectedTemplate?.requiredAspectRatio ?? null)) return;
    updateTemplateMut.mutate(
      { id: selectedId, data: { requiredAspectRatio: next } },
      { onSuccess: () => invalidate() }
    );
  };

  const toggleDateStampRequired = () => {
    if (!selectedId) return;
    updateTemplateMut.mutate(
      { id: selectedId, data: { dateStampRequired: !(selectedTemplate?.dateStampRequired ?? false) } },
      { onSuccess: () => invalidate() }
    );
  };

  const deleteRow = useCallback((id: string) => {
    setRows((prev) => prev.filter((r) => r._id !== id));
    setDirty(true);
    setSaved(false);
  }, []);

  const addRow = () => {
    const newRow: TaggedRow = {
      category: "",
      description: "",
      entryType: activeTab,
      _id: `row-${_idCounter++}`,
    };
    setRows((prev) => [...prev, newRow]);
    setDirty(true);
    setSaved(false);
  };

  const addRowToGroup = (category: string) => {
    const newRow: TaggedRow = {
      category,
      description: "",
      entryType: activeTab,
      _id: `row-${_idCounter++}`,
    };
    setRows((prev) => {
      let lastIdx = -1;
      prev.forEach((r, i) => {
        if ((r.entryType ?? "inventory") === activeTab && r.category === category) lastIdx = i;
      });
      if (lastIdx === -1) return [...prev, newRow];
      const next = [...prev];
      next.splice(lastIdx + 1, 0, newRow);
      return next;
    });
    setDirty(true);
    setSaved(false);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setRows((prev) => {
      const oldIndex = prev.findIndex((r) => r._id === active.id);
      const newIndex = prev.findIndex((r) => r._id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    setDirty(true);
    setSaved(false);
  };

  const handleSave = () => {
    if (!selectedId) return;
    setSaving(true);
    const entries = rows.map(({ _id, ...rest }) => ({
      dso: rest.sortOrder,
      entryType: rest.entryType ?? "inventory",
      category: rest.category || undefined,
      description: rest.description || undefined,
      looking: rest.looking || undefined,
      location: rest.location || undefined,
      fua: rest.fua,
      isRequired: rest.isRequired,
      repairCategory: rest.repairCategory || undefined,
      commentStatus: rest.commentStatus || undefined,
      reportFlag: rest.reportFlag,
    }));
    replaceEntriesMut.mutate(
      { id: selectedId, data: { entries } },
      {
        onSuccess: () => {
          invalidate();
          setSaving(false);
          setDirty(false);
          setSaved(true);
          setTimeout(() => setSaved(false), 2500);
        },
        onError: () => setSaving(false),
      }
    );
  };

  const moveGroup = (category: string, direction: "up" | "down") => {
    setRows((prev) => {
      const groupOrder: string[] = [];
      const groupedRows: Record<string, TaggedRow[]> = {};
      for (const row of prev) {
        if ((row.entryType ?? "inventory") !== activeTab) continue;
        const cat = row.category || "Uncategorized";
        if (!groupedRows[cat]) { groupOrder.push(cat); groupedRows[cat] = []; }
        groupedRows[cat].push(row);
      }
      const idx = groupOrder.indexOf(category);
      if (idx === -1) return prev;
      if (direction === "up" && idx === 0) return prev;
      if (direction === "down" && idx === groupOrder.length - 1) return prev;
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      [groupOrder[idx], groupOrder[swapIdx]] = [groupOrder[swapIdx], groupOrder[idx]];
      const reordered = groupOrder.flatMap((cat) => groupedRows[cat] ?? []);
      const result: TaggedRow[] = [];
      let fi = 0;
      for (const row of prev) {
        result.push((row.entryType ?? "inventory") === activeTab ? reordered[fi++] : row);
      }
      return result;
    });
    setDirty(true);
    setSaved(false);
  };

  // ── Rename handlers ──────────────────────────────────────────────────────────
  const startRename = (id: string, currentName: string) => {
    setRenamingId(id);
    setRenameValue(currentName);
  };

  const commitRename = () => {
    if (!renamingId) return;
    const trimmed = renameValue.trim();
    if (trimmed) {
      updateTemplateMut.mutate(
        { id: renamingId, data: { name: trimmed } },
        { onSuccess: () => invalidate() }
      );
    }
    setRenamingId(null);
  };

  const cancelRename = () => setRenamingId(null);

  // ── Create template handlers ──────────────────────────────────────────────────
  const openCreateDialog = (sourceId?: string) => {
    setCreateName("");
    setCreateSourceId(sourceId ?? "__blank__");
    setCreateOpen(true);
  };

  const handleCreate = () => {
    const trimmed = createName.trim();
    if (!trimmed) return;
    createTemplateMut.mutate(
      { data: { name: trimmed, sourceId: createSourceId === "__blank__" ? undefined : createSourceId } },
      {
        onSuccess: (tpl) => {
          invalidate();
          setCreateOpen(false);
          setSelectedId(tpl.id);
        },
      }
    );
  };

  // ── Export template ───────────────────────────────────────────────────────────
  const handleExport = (id: string) => {
    const tpl = templates?.find((t) => t.id === id);
    if (!tpl) return;
    exportTemplateToXlsx({
      name: tpl.name,
      fuaLabel: tpl.fuaLabel ?? undefined,
      hiddenColumns: (tpl.hiddenColumns as ColumnVisibility) ?? {},
      entries: (tpl.entries ?? []).map((e) => ({
        entryType: (e.entryType as "inventory" | "defect") ?? "inventory",
        category: e.category ?? undefined,
        description: e.description ?? undefined,
        looking: e.looking ?? undefined,
        location: e.location ?? undefined,
        sortOrder: e.dso ?? undefined,
        fua: e.fua ?? undefined,
        isRequired: e.isRequired ?? undefined,
      })),
    });
  };

  // ── Import template ───────────────────────────────────────────────────────────
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImporting(true);
    try {
      const parsed = await importTemplateFromXlsx(file);
      setImportParsed(parsed);
      setImportNewName(parsed.name);
      setImportMode("new");
      setImportTargetId(templates?.[0]?.id ?? "");
      setImportDialogOpen(true);
    } catch {
      alert("Could not read the file. Make sure it's a template .xlsx exported from this app.");
    } finally {
      setImporting(false);
    }
  };

  const handleImportApply = async () => {
    if (!importParsed) return;
    setImporting(true);
    const entries = importParsed.entries.map((en) => ({
      dso: en.sortOrder,
      entryType: (en.entryType ?? "inventory") as "inventory" | "defect",
      category: en.category || undefined,
      description: en.description || undefined,
      looking: en.looking || undefined,
      location: en.location || undefined,
      fua: en.fua,
      isRequired: en.isRequired,
    }));
    try {
      if (importMode === "update" && importTargetId) {
        await replaceEntriesMut.mutateAsync({ id: importTargetId, data: { entries } });
        await updateTemplateMut.mutateAsync({
          id: importTargetId,
          data: { fuaLabel: importParsed.fuaLabel, hiddenColumns: importParsed.hiddenColumns },
        });
        invalidate();
        setSelectedId(importTargetId);
      } else {
        const name = importNewName.trim() || importParsed.name;
        const newTpl = await createTemplateMut.mutateAsync({ data: { name } });
        await replaceEntriesMut.mutateAsync({ id: newTpl.id, data: { entries } });
        await updateTemplateMut.mutateAsync({
          id: newTpl.id,
          data: { fuaLabel: importParsed.fuaLabel, hiddenColumns: importParsed.hiddenColumns },
        });
        invalidate();
        setSelectedId(newTpl.id);
      }
      setImportDialogOpen(false);
      setImportParsed(null);
    } catch {
      alert("Import failed. Please try again.");
    } finally {
      setImporting(false);
    }
  };

  // ── Copy entries from another template ────────────────────────────────────────
  const openCopyDialog = () => {
    const otherTpl = (templates ?? []).find((t) => t.id !== selectedId);
    setCopySourceId(otherTpl?.id ?? "");
    setCopyEntryType(activeTab);
    setCopyMode("append");
    setCopyDialogOpen(true);
  };

  const handleCopyEntries = () => {
    if (!copySourceId || !templates) return;
    const srcTpl = templates.find((t) => t.id === copySourceId);
    if (!srcTpl) return;

    const typesToCopy: ("inventory" | "defect")[] =
      copyEntryType === "both" ? ["inventory", "defect"] : [copyEntryType];

    const srcRows = tagRows(
      (srcTpl.entries ?? [])
        .filter((e) => typesToCopy.includes((e.entryType as "inventory" | "defect") ?? "inventory"))
        .map(entryToRow)
    );

    setRows((prev) => {
      if (copyMode === "replace") {
        const kept = prev.filter(
          (r) => !typesToCopy.includes((r.entryType ?? "inventory") as "inventory" | "defect")
        );
        return [...kept, ...srcRows];
      }
      return [...prev, ...srcRows];
    });

    setDirty(true);
    setSaved(false);
    setCopyDialogOpen(false);
  };

  const copySourceTemplate = templates?.find((t) => t.id === copySourceId);
  const copyPreviewCount =
    copySourceTemplate
      ? (copySourceTemplate.entries ?? []).filter((e) => {
          const et = (e.entryType as "inventory" | "defect") ?? "inventory";
          return copyEntryType === "both" ? true : et === copyEntryType;
        }).length
      : 0;

  // ── Delete template ───────────────────────────────────────────────────────────
  const handleDelete = (id: string) => {
    const tplName = templates?.find((t) => t.id === id)?.name ?? id;
    if (!confirm(`Delete template "${tplName}"? This cannot be undone.`)) return;
    deleteTemplateMut.mutate(
      { id },
      {
        onSuccess: () => {
          invalidate();
          if (selectedId === id) {
            const remaining = (templates ?? []).filter((t) => t.id !== id);
            setSelectedId(remaining[0]?.id ?? null);
          }
        },
      }
    );
  };

  // ── Loading / error states ────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <AppNav />
        <main className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading templates…
          </div>
        </main>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <AppNav />
        <main className="flex-1 flex items-center justify-center">
          <p className="text-destructive">Failed to load templates. Check your connection and refresh.</p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav />

      <main className="flex-1 p-6 max-w-[1400px] mx-auto w-full">
        <div className="mb-6 flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold">Settings</h1>
            <p className="text-muted-foreground mt-1">
              Customize the photo log entry templates used when creating new logs.
              Changes are shared across all devices.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={async () => {
              await logoutSession();
              window.dispatchEvent(new Event("app:unauthorized"));
            }}
          >
            Sign Out
          </Button>
        </div>

        <Card className="flex flex-col overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <CardTitle className="text-base">Photo Log Templates</CardTitle>
                <CardDescription className="mt-0.5">
                  Edit the default rows pre-populated when you create a new log.
                </CardDescription>
              </div>
            </div>

            {/* Template selector */}
            <div className="flex items-center gap-1.5 flex-wrap mt-3">
              {(templates ?? []).map((t) => {
                const isSelected = t.id === selectedId;
                const isRenaming = renamingId === t.id;

                return (
                  <div key={t.id} className="relative group/pill">
                    {isRenaming ? (
                      <div className="flex items-center gap-1 px-2 py-1 rounded-md border border-primary bg-primary/5">
                        <input
                          ref={renameInputRef}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename();
                            if (e.key === "Escape") cancelRename();
                          }}
                          className="text-sm font-medium bg-transparent outline-none min-w-0 w-32"
                        />
                        <button onClick={commitRename} className="text-primary hover:text-primary/70">
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={cancelRename} className="text-muted-foreground hover:text-foreground">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setSelectedId(t.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                        }`}
                      >
                        {t.name}
                        <span className={`text-[10px] font-mono tabular-nums ${isSelected ? "text-primary-foreground/60" : "text-muted-foreground/50"}`}>
                          v{t.version}
                        </span>
                      </button>
                    )}

                  </div>
                );
              })}

              {/* New template button */}
              <button
                onClick={() => openCreateDialog()}
                className="flex items-center gap-1 px-3 py-1.5 rounded-md text-sm font-medium border border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors"
              >
                <Plus className="h-3.5 w-3.5" /> New Template
              </button>

              {/* Import from Excel */}
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                onClick={() => importInputRef.current?.click()}
                disabled={importing}
                className="flex items-center gap-1 px-3 py-1.5 rounded-md text-sm font-medium border border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {importing
                  ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Importing…</>
                  : <><Upload className="h-3.5 w-3.5" /> Import Excel</>
                }
              </button>
            </div>

            <div className="flex items-center justify-between mt-3 pt-3 border-t flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground font-medium">{selectedTemplate?.name}</span>
                <span className="text-muted-foreground/50 text-xs">·</span>
                <span className="text-sm text-muted-foreground">{rows.length} rows</span>
                {selectedTemplate && (
                  <>
                    <span className="text-muted-foreground/50 text-xs">·</span>
                    <span className="text-xs font-mono text-muted-foreground/60 tabular-nums" title="Template version — increments each time this template is saved">v{selectedTemplate.version}</span>
                  </>
                )}
                {selectedTemplate && (
                  <>
                    <span className="text-muted-foreground/50 text-xs hidden sm:inline">·</span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1 h-7 px-2 text-muted-foreground hover:text-foreground"
                        onClick={() => startRename(selectedTemplate.id, selectedTemplate.name)}
                        title="Rename template"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Rename
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1 h-7 px-2 text-muted-foreground hover:text-foreground"
                        onClick={() => openCreateDialog(selectedTemplate.id)}
                        title="Duplicate template"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicate
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1 h-7 px-2 text-muted-foreground hover:text-foreground"
                        onClick={() => handleExport(selectedTemplate.id)}
                        title="Export to Excel"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1 text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2"
                        onClick={() => handleDelete(selectedTemplate.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </div>
              <Button
                size="sm"
                className="gap-1.5"
                onClick={handleSave}
                disabled={!dirty || saving}
              >
                {saving
                  ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
                  : saved
                  ? <><Check className="h-3.5 w-3.5" /> Saved</>
                  : <><Save className="h-3.5 w-3.5" /> Save Changes</>
                }
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex flex-col">
            {/* Inventory / Defect tab bar */}
            <div className="flex items-center border-b bg-muted/20">
              {(["inventory", "defect"] as const).map((tab) => {
                const count = rows.filter((r) => (r.entryType ?? "inventory") === tab).length;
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
              <div className="ml-auto pr-3 flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 h-8 text-muted-foreground"
                  onClick={openCopyDialog}
                  disabled={!templates || templates.filter((t) => t.id !== selectedId).length === 0}
                  title="Copy entries from another template"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy from…
                </Button>
                <Button variant="ghost" size="sm" className="gap-1.5 h-8" onClick={addRow}>
                  <Plus className="h-3.5 w-3.5" />
                  Add {activeTab === "inventory" ? "Inventory" : "Defect"} Row
                </Button>
              </div>
            </div>

            {/* Column visibility toggles */}
            <div className="flex items-center gap-5 px-4 py-2 border-b bg-muted/10 flex-wrap">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider shrink-0">Hide columns:</span>
              {activeTab === "defect" ? (
                <>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defFua} onChange={() => toggleHiddenColumn("defFua")} />
                    <span className="text-sm text-foreground">{fuaLabel}</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defLocation} onChange={() => toggleHiddenColumn("defLocation")} />
                    <span className="text-sm text-foreground">Location</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defLooking} onChange={() => toggleHiddenColumn("defLooking")} />
                    <span className="text-sm text-foreground">Looking</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defRepairCategory} onChange={() => toggleHiddenColumn("defRepairCategory")} />
                    <span className="text-sm text-foreground">Repair Cat.</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defCommentStatus} onChange={() => toggleHiddenColumn("defCommentStatus")} />
                    <span className="text-sm text-foreground">Comment Status</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.defReportFlag} onChange={() => toggleHiddenColumn("defReportFlag")} />
                    <span className="text-sm text-foreground">Report Flag</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.photoEnd} onChange={() => toggleHiddenColumn("photoEnd")} />
                    <span className="text-sm text-foreground">Photo # (End)</span>
                  </label>
                </>
              ) : (
                <>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.invLocation} onChange={() => toggleHiddenColumn("invLocation")} />
                    <span className="text-sm text-foreground">Location</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.invLooking} onChange={() => toggleHiddenColumn("invLooking")} />
                    <span className="text-sm text-foreground">Looking</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.invRepairCategory} onChange={() => toggleHiddenColumn("invRepairCategory")} />
                    <span className="text-sm text-foreground">Repair Cat.</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.invCommentStatus} onChange={() => toggleHiddenColumn("invCommentStatus")} />
                    <span className="text-sm text-foreground">Comment Status</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.invReportFlag} onChange={() => toggleHiddenColumn("invReportFlag")} />
                    <span className="text-sm text-foreground">Report Flag</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" className="h-3.5 w-3.5 rounded accent-primary cursor-pointer" checked={!!hiddenColumns.photoEnd} onChange={() => toggleHiddenColumn("photoEnd")} />
                    <span className="text-sm text-foreground">Photo # (End)</span>
                  </label>
                </>
              )}
            </div>

            {/* Agency photo requirements (used by the field app & Photos Working corrections) */}
            <div className="flex flex-col gap-2 px-4 py-3 border-b bg-muted/10">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Photo requirements
              </span>
              <div className="flex items-center gap-6 flex-wrap">
                {/* Required aspect ratio */}
                <div className="flex items-center gap-1.5">
                  <label className="text-sm text-foreground">Aspect ratio</label>
                  <select
                    value={selectedTemplate?.requiredAspectRatio ?? ""}
                    onChange={(e) => commitAspectRatio(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-primary"
                  >
                    <option value="">No requirement</option>
                    {["4:3", "3:2", "16:9", "1:1", "2:3", "3:4"].map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>

                {/* Max photo size */}
                <div className="flex items-center gap-1.5">
                  <label className="text-sm text-foreground">Max size</label>
                  <input
                    type="number"
                    min={1}
                    step={50}
                    inputMode="numeric"
                    value={maxPhotoSizeDraft}
                    placeholder="No limit"
                    onChange={(e) => setMaxPhotoSizeDraft(e.target.value)}
                    onBlur={commitMaxPhotoSize}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    className="w-28 h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-primary"
                  />
                  <span className="text-sm text-muted-foreground">KB</span>
                </div>

                {/* Date/time stamp required */}
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                    checked={!!selectedTemplate?.dateStampRequired}
                    onChange={toggleDateStampRequired}
                  />
                  <span className="text-sm text-foreground">Date/time stamp required</span>
                </label>
              </div>
              <span className="text-xs text-muted-foreground">
                These presets drive the Photos Working corrections (crop, resize, stamp). Field crews also shrink photos to the max size at sync time.
              </span>
            </div>

            {/* Word Template */}
            <WordTemplateSection
              selectedId={selectedId}
              selectedTemplate={selectedTemplate ?? null}
            />

            <div className="overflow-x-auto">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <Table className="min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8" />
                      <TableHead className="w-8 text-center text-xs">#</TableHead>
                      {activeTab === "defect" ? (
                        <>
                          {!hiddenColumns.defFua && (
                            <TableHead className="w-12 text-center text-xs group/fua">
                              {fuaLabelEditing ? (
                                <input
                                  value={fuaLabelDraft}
                                  autoFocus
                                  onChange={(e) => setFuaLabelDraft(e.target.value)}
                                  onBlur={commitFuaLabel}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitFuaLabel();
                                    if (e.key === "Escape") setFuaLabelEditing(false);
                                  }}
                                  className="w-full text-xs text-center bg-transparent border-b border-primary outline-none font-medium"
                                />
                              ) : (
                                <button
                                  onClick={() => { setFuaLabelEditing(true); setFuaLabelDraft(fuaLabel); }}
                                  className="flex items-center gap-1 mx-auto text-xs font-medium hover:text-foreground transition-colors"
                                  title="Click to rename this column"
                                >
                                  {fuaLabel}
                                  <Pencil className="h-2.5 w-2.5 opacity-0 group-hover/fua:opacity-60" />
                                </button>
                              )}
                            </TableHead>
                          )}
                          <TableHead className="w-20 text-center">DSO</TableHead>
                          <TableHead className="w-36">Category</TableHead>
                          {!hiddenColumns.defLocation && <TableHead className="w-36">Location</TableHead>}
                          {!hiddenColumns.defLooking && <TableHead className="w-40">Looking</TableHead>}
                          <TableHead className="w-52">Description</TableHead>
                          {!hiddenColumns.defRepairCategory && <TableHead className="w-28 text-center text-xs">Repair Cat.</TableHead>}
                          {!hiddenColumns.defCommentStatus && <TableHead className="w-28 text-center text-xs">Comment Status</TableHead>}
                          {!hiddenColumns.defReportFlag && <TableHead className="w-12 text-center text-xs">Report Flag</TableHead>}
                        </>
                      ) : (
                        <>
                          <TableHead className="w-20 text-center">DSO</TableHead>
                          <TableHead className="w-44">Category</TableHead>
                          <TableHead>Description</TableHead>
                          {!hiddenColumns.invLooking && <TableHead className="w-40">Looking</TableHead>}
                          {!hiddenColumns.invLocation && <TableHead className="w-40">Location</TableHead>}
                          <TableHead className="w-12 text-center text-xs">Req</TableHead>
                          {!hiddenColumns.invRepairCategory && <TableHead className="w-28 text-center text-xs">Repair Cat.</TableHead>}
                          {!hiddenColumns.invCommentStatus && <TableHead className="w-28 text-center text-xs">Comment Status</TableHead>}
                          {!hiddenColumns.invReportFlag && <TableHead className="w-20 text-center text-xs">Report Flag</TableHead>}
                        </>
                      )}
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={activeTab === "defect"
                            ? 6 + (hiddenColumns.defFua ? 0 : 1) + (hiddenColumns.defLocation ? 0 : 1) + (hiddenColumns.defLooking ? 0 : 1) + (hiddenColumns.defRepairCategory ? 0 : 1) + (hiddenColumns.defCommentStatus ? 0 : 1) + (hiddenColumns.defReportFlag ? 0 : 1)
                            : 7 + (hiddenColumns.invLooking ? 0 : 1) + (hiddenColumns.invLocation ? 0 : 1) + (hiddenColumns.invRepairCategory ? 0 : 1) + (hiddenColumns.invCommentStatus ? 0 : 1) + (hiddenColumns.invReportFlag ? 0 : 1)
                          } className="text-center py-10 text-muted-foreground italic text-sm">
                          {activeTab === "inventory"
                            ? "No inventory rows — click \"Add Inventory Row\" to get started."
                            : "No defect rows — click \"Add Defect Row\" to document defect photo slots."}
                        </TableCell>
                      </TableRow>
                    ) : (() => {
                      const groups: { category: string; items: TaggedRow[] }[] = [];
                      const seen = new Map<string, TaggedRow[]>();
                      for (const row of filteredRows) {
                        const cat = row.category || "Uncategorized";
                        if (!seen.has(cat)) {
                          const arr: TaggedRow[] = [];
                          seen.set(cat, arr);
                          groups.push({ category: cat, items: arr });
                        }
                        seen.get(cat)!.push(row);
                      }

                      let rowNum = 0;

                      return (
                        <SortableContext items={filteredIds} strategy={verticalListSortingStrategy}>
                          {groups.map(({ category, items }, groupIdx) => {
                            const isCollapsed = collapsedGroups.has(category);
                            return (
                              <React.Fragment key={`grp-${category}`}>
                                <TableRow className="bg-muted/50 hover:bg-muted/70 select-none border-t-2 border-border/40 group/hdr">
                                  <TableCell colSpan={activeTab === "defect"
                                      ? 6 + (hiddenColumns.defFua ? 0 : 1) + (hiddenColumns.defLocation ? 0 : 1) + (hiddenColumns.defLooking ? 0 : 1) + (hiddenColumns.defRepairCategory ? 0 : 1) + (hiddenColumns.defCommentStatus ? 0 : 1) + (hiddenColumns.defReportFlag ? 0 : 1)
                                      : 7 + (hiddenColumns.invLooking ? 0 : 1) + (hiddenColumns.invLocation ? 0 : 1) + (hiddenColumns.invRepairCategory ? 0 : 1) + (hiddenColumns.invCommentStatus ? 0 : 1) + (hiddenColumns.invReportFlag ? 0 : 1)
                                    } className="py-1.5 px-2">
                                    <div className="flex items-center gap-2">
                                      <button
                                        onClick={() => toggleGroup(category)}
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
                                        onClick={() => addRowToGroup(category)}
                                        className="opacity-0 group-hover/hdr:opacity-100 transition-opacity flex items-center gap-1 text-xs text-muted-foreground hover:text-primary px-2 py-0.5 rounded hover:bg-primary/5"
                                        title={`Add row to "${category}"`}
                                      >
                                        <Plus className="h-3 w-3" /> Add row
                                      </button>
                                      <div className="opacity-0 group-hover/hdr:opacity-100 transition-opacity flex items-center border rounded overflow-hidden">
                                        <button
                                          onClick={() => moveGroup(category, "up")}
                                          disabled={groupIdx === 0}
                                          className="p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-20 disabled:cursor-not-allowed"
                                          title="Move group up"
                                        >
                                          <ChevronUp className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          onClick={() => moveGroup(category, "down")}
                                          disabled={groupIdx === groups.length - 1}
                                          className="p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-20 disabled:cursor-not-allowed"
                                          title="Move group down"
                                        >
                                          <ChevronDown className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                      {isCollapsed && (
                                        <span className="flex items-center gap-1 text-xs text-muted-foreground/50 italic">
                                          <EyeOff className="h-3 w-3" /> hidden
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                                {!isCollapsed && items.map((row) => {
                                  const idx = rowNum++;
                                  return (
                                    <SortableTemplateRow
                                      key={row._id}
                                      row={row}
                                      index={idx}
                                      hiddenColumns={hiddenColumns}
                                      onUpdate={updateRow}
                                      onDelete={deleteRow}
                                      activeTab={activeTab}
                                    />
                                  );
                                })}
                              </React.Fragment>
                            );
                          })}
                        </SortableContext>
                      );
                    })()}
                  </TableBody>
                </Table>
              </DndContext>
            </div>
          </CardContent>
        </Card>
      </main>

      {/* Copy Entries Dialog */}
      <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Copy entries from another template</DialogTitle>
            <DialogDescription>
              Choose a source template and which entry types to copy into <strong>{selectedTemplate?.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-1">
            {/* Source template */}
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Copy from</label>
              <Select value={copySourceId} onValueChange={setCopySourceId}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue placeholder="Select a template…" />
                </SelectTrigger>
                <SelectContent>
                  {(templates ?? []).filter((t) => t.id !== selectedId).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Entry type */}
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">What to copy</label>
              <div className="grid grid-cols-3 gap-2">
                {(["inventory", "defect", "both"] as const).map((type) => (
                  <button
                    key={type}
                    onClick={() => setCopyEntryType(type)}
                    className={`px-3 py-2 rounded-md border text-sm font-medium transition-colors ${
                      copyEntryType === type
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {type === "inventory" ? "Inventory" : type === "defect" ? "Defect" : "Both"}
                  </button>
                ))}
              </div>
            </div>

            {/* Merge mode */}
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">How to apply</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setCopyMode("append")}
                  className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-md border text-sm transition-colors ${
                    copyMode === "append"
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <span className="font-medium">Append</span>
                  <span className="text-xs opacity-70">Add to existing rows</span>
                </button>
                <button
                  onClick={() => setCopyMode("replace")}
                  className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-md border text-sm transition-colors ${
                    copyMode === "replace"
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <span className="font-medium">Replace</span>
                  <span className="text-xs opacity-70">Overwrite copied types</span>
                </button>
              </div>
            </div>

            {copySourceId && (
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-md px-3 py-2">
                {copyPreviewCount > 0
                  ? <>Will copy <strong>{copyPreviewCount}</strong> {copyEntryType === "both" ? "total" : copyEntryType} {copyPreviewCount === 1 ? "row" : "rows"} from <strong>{copySourceTemplate?.name}</strong>{copyMode === "replace" ? ", replacing existing rows of those types" : ""}.</>
                  : <>No {copyEntryType === "both" ? "" : `${copyEntryType} `}rows found in <strong>{copySourceTemplate?.name}</strong>.</>
                }
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCopyDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={handleCopyEntries}
              disabled={!copySourceId || copyPreviewCount === 0}
              className="gap-2"
            >
              <Copy className="h-4 w-4" />
              Copy {copyPreviewCount > 0 ? `${copyPreviewCount} rows` : "entries"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={(v) => { if (!v) { setImportDialogOpen(false); setImportParsed(null); } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Import from Excel</DialogTitle>
            <DialogDescription>
              {importParsed && (
                <>
                  <strong>{importParsed.entries.length}</strong> rows parsed ({importParsed.entries.filter((e) => (e.entryType ?? "inventory") === "inventory").length} inventory, {importParsed.entries.filter((e) => e.entryType === "defect").length} defect).
                  Choose whether to create a new template or replace an existing one.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-1">
            {/* Mode selector */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setImportMode("new")}
                className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-md border text-sm transition-colors ${importMode === "new" ? "border-primary bg-primary/5 text-primary font-medium" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
              >
                <span className="font-medium text-sm">New template</span>
                <span className="text-xs opacity-70">Create a fresh template</span>
              </button>
              <button
                onClick={() => setImportMode("update")}
                className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-md border text-sm transition-colors ${importMode === "update" ? "border-primary bg-primary/5 text-primary font-medium" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
              >
                <span className="font-medium text-sm">Update existing</span>
                <span className="text-xs opacity-70">Replace an existing template</span>
              </button>
            </div>

            {importMode === "new" && (
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium">Template name</label>
                <Input
                  value={importNewName}
                  onChange={(e) => setImportNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleImportApply(); }}
                  placeholder="e.g. My Custom Template"
                  autoFocus
                />
              </div>
            )}

            {importMode === "update" && (
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium">Template to update</label>
                <Select value={importTargetId} onValueChange={setImportTargetId}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder="Select a template…" />
                  </SelectTrigger>
                  <SelectContent>
                    {(templates ?? []).map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-amber-600">This will replace all entries and settings for the selected template. This cannot be undone.</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setImportDialogOpen(false); setImportParsed(null); }}>Cancel</Button>
            <Button
              onClick={handleImportApply}
              disabled={importing || (importMode === "update" && !importTargetId)}
              className="gap-2"
            >
              {importing
                ? <><Loader2 className="h-4 w-4 animate-spin" /> Importing…</>
                : <><Upload className="h-4 w-4" /> {importMode === "new" ? "Create Template" : "Update Template"}</>
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New Template Dialog */}
      <Dialog open={createOpen} onOpenChange={(v) => { if (!v) setCreateOpen(false); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New Template</DialogTitle>
            <DialogDescription>
              Give your template a name and optionally copy rows from an existing one.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Template name</label>
              <Input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
                placeholder="e.g. Culvert Inspection"
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Start from</label>
              <Select value={createSourceId} onValueChange={setCreateSourceId}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__blank__">Blank template</SelectItem>
                  {(templates ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              onClick={handleCreate}
              disabled={!createName.trim() || createTemplateMut.isPending}
            >
              {createTemplateMut.isPending ? "Creating…" : "Create Template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

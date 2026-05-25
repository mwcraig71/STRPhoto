import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Plus, Trash2, Save, Check, GripVertical, ChevronDown, ChevronRight, ChevronUp, EyeOff } from "lucide-react";
import AppNav from "@/components/app-nav";
import {
  getTemplate, saveTemplate, isCustomized,
  TEMPLATE_STATES, type TemplateState, type NcTemplateEntry,
} from "@/lib/template-store";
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

const TEMPLATE_LABELS: Record<TemplateState, string> = {
  NC: "NC — NCDOT Standard",
  TX: "TX — Texas Standard",
  "TX - NSTM": "TX-NSTM — Fracture Critical",
};

// ── Sortable row ──────────────────────────────────────────────────────────────
function SortableTemplateRow({
  row,
  index,
  onUpdate,
  onDelete,
}: {
  row: NcTemplateEntry & { _id: string };
  index: number;
  onUpdate: (id: string, field: keyof NcTemplateEntry, value: any) => void;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row._id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <TableRow ref={setNodeRef} style={style} className="group">
      <TableCell className="w-8 p-0 pl-1">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground p-1.5 touch-none"
          tabIndex={-1}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </TableCell>
      <TableCell className="pl-1 text-center text-xs text-muted-foreground w-8">
        {index + 1}
      </TableCell>
      <TableCell className="p-1 w-16">
        <Input
          type="number"
          min={1}
          value={row.sortOrder ?? ""}
          onChange={(e) => onUpdate(row._id, "sortOrder", e.target.value === "" ? undefined : (parseInt(e.target.value, 10) || undefined))}
          className="h-7 text-sm text-center font-mono"
          placeholder="—"
        />
      </TableCell>
      <TableCell className="p-1">
        <CategoryInput
          value={row.category}
          onCommit={(v) => onUpdate(row._id, "category", v)}
        />
      </TableCell>
      <TableCell className="p-1">
        <Input
          value={row.description}
          onChange={(e) => onUpdate(row._id, "description", e.target.value)}
          className="h-7 text-sm"
          placeholder="Description"
        />
      </TableCell>
      <TableCell className="p-1">
        <Input
          value={row.looking ?? ""}
          onChange={(e) => onUpdate(row._id, "looking", e.target.value)}
          className="h-7 text-sm"
          placeholder="Looking…"
        />
      </TableCell>
      <TableCell className="p-1">
        <Input
          value={row.location ?? ""}
          onChange={(e) => onUpdate(row._id, "location", e.target.value)}
          className="h-7 text-sm"
          placeholder="Location…"
        />
      </TableCell>
      <TableCell className="pr-3 w-10">
        <button
          onClick={() => onDelete(row._id)}
          className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all p-1 rounded"
          title="Delete row"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </TableCell>
    </TableRow>
  );
}

// ── Category input — commits on blur to avoid mid-typing re-groups ─────────────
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

type TaggedRow = NcTemplateEntry & { _id: string };
let _idCounter = 0;
const tagRows = (rows: NcTemplateEntry[]): TaggedRow[] =>
  rows.map((r) => ({ ...r, _id: `row-${_idCounter++}` }));

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Settings() {
  const [selectedState, setSelectedState] = useState<TemplateState>("NC");
  const [rows, setRows] = useState<TaggedRow[]>(() => tagRows(getTemplate("NC")));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<"inventory" | "defect">("inventory");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  useEffect(() => {
    setRows(tagRows(getTemplate(selectedState)));
    setDirty(false);
    setSaved(false);
    setActiveTab("inventory");
    setCollapsedGroups(new Set());
  }, [selectedState]);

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
      // Insert after the last row in this category (within the current entryType)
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
    // Strip internal _id before saving
    saveTemplate(selectedState, rows.map(({ _id, ...rest }) => rest));
    setDirty(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const moveGroup = (category: string, direction: "up" | "down") => {
    setRows((prev) => {
      // Build group order for the active tab only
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
      // Rebuild full rows array, replacing active-tab rows with the reordered ones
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

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav />

      <main className="flex-1 p-6 max-w-[1400px] mx-auto w-full">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Customize the photo log entry templates used when creating new logs.
          </p>
        </div>

        <Card className="flex flex-col overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <CardTitle className="text-base">Photo Log Templates</CardTitle>
                <CardDescription className="mt-0.5">
                  Edit the default rows pre-populated when you create a new log for a given state type.
                </CardDescription>
              </div>

              <div className="flex gap-1.5 flex-wrap">
                {TEMPLATE_STATES.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSelectedState(s)}
                    className={`relative px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                      selectedState === s
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                    }`}
                  >
                    {s}
                    {isCustomized(s) && selectedState !== s && (
                      <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-amber-500 border border-background" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between mt-3 pt-3 border-t flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">{TEMPLATE_LABELS[selectedState]}</span>
                <span className="text-muted-foreground/50 text-xs">·</span>
                <span className="text-sm text-muted-foreground">{rows.length} rows</span>
                {isCustomized(selectedState) && (
                  <Badge variant="outline" className="text-xs text-amber-600 border-amber-300 bg-amber-50">
                    Modified
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={handleSave}
                  disabled={!dirty}
                >
                  {saved
                    ? <><Check className="h-3.5 w-3.5" /> Saved</>
                    : <><Save className="h-3.5 w-3.5" /> Save Changes</>
                  }
                </Button>
              </div>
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
              <div className="ml-auto pr-3">
                <Button variant="ghost" size="sm" className="gap-1.5 h-8" onClick={addRow}>
                  <Plus className="h-3.5 w-3.5" />
                  Add {activeTab === "inventory" ? "Inventory" : "Defect"} Row
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8" />
                      <TableHead className="w-8 text-center text-xs">#</TableHead>
                      <TableHead className="w-16 text-center">DSO</TableHead>
                      <TableHead className="w-44">Category</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-40">Looking</TableHead>
                      <TableHead className="w-40">Location</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-10 text-muted-foreground italic text-sm">
                          {activeTab === "inventory"
                            ? "No inventory rows — click \"Add Inventory Row\" to get started."
                            : "No defect rows — click \"Add Defect Row\" to document defect photo slots."}
                        </TableCell>
                      </TableRow>
                    ) : (() => {
                      // Build groups preserving order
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

                      // Running index for # column (across all groups)
                      let rowNum = 0;

                      return (
                        <SortableContext items={filteredIds} strategy={verticalListSortingStrategy}>
                          {groups.map(({ category, items }, groupIdx) => {
                            const isCollapsed = collapsedGroups.has(category);
                            return (
                              <React.Fragment key={`grp-${category}`}>
                                {/* Group header row */}
                                <TableRow className="bg-muted/50 hover:bg-muted/70 select-none border-t-2 border-border/40 group/hdr">
                                  <TableCell colSpan={8} className="py-1.5 px-2">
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
                                      {/* Group reorder buttons */}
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
                                {/* Group entries */}
                                {!isCollapsed && items.map((row) => {
                                  const idx = rowNum++;
                                  return (
                                    <SortableTemplateRow
                                      key={row._id}
                                      row={row}
                                      index={idx}
                                      onUpdate={updateRow}
                                      onDelete={deleteRow}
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

    </div>
  );
}

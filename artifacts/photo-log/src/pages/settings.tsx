import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Plus, Trash2, RotateCcw, Save, Check } from "lucide-react";
import AppNav from "@/components/app-nav";
import {
  getTemplate, saveTemplate, resetTemplate, isCustomized,
  TEMPLATE_STATES, type TemplateState, type NcTemplateEntry,
} from "@/lib/template-store";

const TEMPLATE_LABELS: Record<TemplateState, string> = {
  NC: "NC — NCDOT Standard",
  TX: "TX — Texas Standard",
  "TX - NSTM": "TX-NSTM — Fracture Critical",
};

export default function Settings() {
  const [selectedState, setSelectedState] = useState<TemplateState>("NC");
  const [rows, setRows] = useState<NcTemplateEntry[]>(() => getTemplate("NC"));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);

  useEffect(() => {
    setRows(getTemplate(selectedState));
    setDirty(false);
    setSaved(false);
  }, [selectedState]);

  const updateRow = (i: number, field: keyof NcTemplateEntry, value: string) => {
    setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, [field]: value } : r));
    setDirty(true);
    setSaved(false);
  };

  const deleteRow = (i: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
    setDirty(true);
    setSaved(false);
  };

  const addRow = () => {
    setRows((prev) => [...prev, { category: "", description: "" }]);
    setDirty(true);
    setSaved(false);
  };

  const handleSave = () => {
    saveTemplate(selectedState, rows);
    setDirty(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const handleReset = () => {
    const defaults = resetTemplate(selectedState);
    setRows(defaults);
    setDirty(false);
    setSaved(false);
    setResetConfirm(false);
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

        <Card>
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
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setResetConfirm(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Defaults
                </Button>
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

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10 pl-4 text-center text-xs">#</TableHead>
                    <TableHead className="w-16 text-center">DSO</TableHead>
                    <TableHead className="w-44">Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="w-40">Looking</TableHead>
                    <TableHead className="w-40">Location</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground italic text-sm">
                        No rows — click "Add Row" to add the first entry.
                      </TableCell>
                    </TableRow>
                  )}
                  {rows.map((row, i) => (
                    <TableRow key={i} className="group">
                      <TableCell className="pl-4 text-center text-xs text-muted-foreground w-10">
                        {i + 1}
                      </TableCell>
                      <TableCell className="p-1 w-16">
                        <Input
                          type="number"
                          min={1}
                          value={row.sortOrder ?? ""}
                          onChange={(e) => updateRow(i, "sortOrder" as keyof NcTemplateEntry, e.target.value === "" ? (undefined as any) : (parseInt(e.target.value, 10) || undefined as any))}
                          className="h-7 text-sm text-center font-mono"
                          placeholder="—"
                        />
                      </TableCell>
                      <TableCell className="p-1">
                        <Input
                          value={row.category}
                          onChange={(e) => updateRow(i, "category", e.target.value)}
                          className="h-7 text-sm"
                          placeholder="Category"
                        />
                      </TableCell>
                      <TableCell className="p-1">
                        <Input
                          value={row.description}
                          onChange={(e) => updateRow(i, "description", e.target.value)}
                          className="h-7 text-sm"
                          placeholder="Description"
                        />
                      </TableCell>
                      <TableCell className="p-1">
                        <Input
                          value={row.looking ?? ""}
                          onChange={(e) => updateRow(i, "looking", e.target.value)}
                          className="h-7 text-sm"
                          placeholder="Looking…"
                        />
                      </TableCell>
                      <TableCell className="p-1">
                        <Input
                          value={row.location ?? ""}
                          onChange={(e) => updateRow(i, "location", e.target.value)}
                          className="h-7 text-sm"
                          placeholder="Location…"
                        />
                      </TableCell>
                      <TableCell className="pr-3 w-10">
                        <button
                          onClick={() => deleteRow(i)}
                          className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all p-1 rounded"
                          title="Delete row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="p-3 border-t">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={addRow}>
                <Plus className="h-3.5 w-3.5" />
                Add Row
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>

      <Dialog open={resetConfirm} onOpenChange={setResetConfirm}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset to Defaults?</DialogTitle>
            <DialogDescription>
              This will restore the <strong>{selectedState}</strong> template to its original built-in rows.
              Any customizations will be lost.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setResetConfirm(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleReset}>Reset</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

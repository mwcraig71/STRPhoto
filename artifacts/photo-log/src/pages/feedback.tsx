import { useState } from "react";
import { Bug, Lightbulb, CheckCircle2, Eye, CircleDot, Loader2, MessageSquarePlus } from "lucide-react";
import AppNav from "@/components/app-nav";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { FeedbackDialog } from "@/components/feedback-dialog";
import {
  useListFeedback,
  useUpdateFeedback,
  getListFeedbackQueryKey,
} from "@workspace/api-client-react";
import type { FeedbackItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

const TYPE_META: Record<string, { label: string; icon: typeof Bug; color: string }> = {
  bug: { label: "Bug", icon: Bug, color: "text-red-600" },
  improvement: { label: "Suggestion", icon: Lightbulb, color: "text-amber-600" },
};

const STATUS_META: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  new: { label: "New", variant: "default" },
  reviewed: { label: "Reviewed", variant: "secondary" },
  resolved: { label: "Resolved", variant: "outline" },
};

type FilterType = "all" | "bug" | "improvement";
type FilterStatus = "all" | "new" | "reviewed" | "resolved";

export default function FeedbackPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showSubmit, setShowSubmit] = useState(false);
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("new");

  const { data: items = [], isLoading } = useListFeedback();
  const updateFeedback = useUpdateFeedback();

  const filtered = items.filter((item) => {
    if (filterType !== "all" && item.type !== filterType) return false;
    if (filterStatus !== "all" && item.status !== filterStatus) return false;
    return true;
  });

  const handleStatusChange = (item: FeedbackItem, status: string) => {
    updateFeedback.mutate(
      { id: item.id, data: { status: status as FeedbackItem["status"] } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListFeedbackQueryKey() });
        },
        onError: () => toast({ title: "Failed to update status", variant: "destructive" }),
      }
    );
  };

  const counts = {
    all: items.length,
    new: items.filter((i) => i.status === "new").length,
    reviewed: items.filter((i) => i.status === "reviewed").length,
    resolved: items.filter((i) => i.status === "resolved").length,
    bug: items.filter((i) => i.type === "bug").length,
    improvement: items.filter((i) => i.type === "improvement").length,
  };

  return (
    <div className="min-h-screen bg-background">
      <AppNav
        actions={
          <Button size="sm" onClick={() => setShowSubmit(true)}>
            <MessageSquarePlus className="h-3.5 w-3.5 mr-1.5" />
            Submit Feedback
          </Button>
        }
      />

      <main className="max-w-[900px] mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Feedback Review</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Bug reports and improvement suggestions from the web and mobile apps.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-sm">
          {[
            { key: "all", label: `All (${counts.all})` },
            { key: "new", label: `New (${counts.new})` },
            { key: "reviewed", label: `Reviewed (${counts.reviewed})` },
            { key: "resolved", label: `Resolved (${counts.resolved})` },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilterStatus(key as FilterStatus)}
              className={`px-3 py-1 rounded-full border font-medium transition-colors ${
                filterStatus === key
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground/50"
              }`}
            >
              {label}
            </button>
          ))}

          <div className="ml-auto">
            <Select value={filterType} onValueChange={(v) => setFilterType(v as FilterType)}>
              <SelectTrigger className="h-7 text-xs w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types ({counts.all})</SelectItem>
                <SelectItem value="bug">Bugs ({counts.bug})</SelectItem>
                <SelectItem value="improvement">Suggestions ({counts.improvement})</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground gap-3">
            <CheckCircle2 className="h-10 w-10" />
            <p className="text-sm">No feedback matches the current filters.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const tm = TYPE_META[item.type] ?? TYPE_META.improvement;
              const Icon = tm.icon;
              const sm = STATUS_META[item.status] ?? STATUS_META.new;
              return (
                <div
                  key={item.id}
                  className="border rounded-lg p-4 bg-card flex gap-4 items-start"
                >
                  <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${tm.color}`} />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {tm.label}
                      </span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="text-xs text-muted-foreground capitalize">{item.platform}</span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{item.message}</p>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-2">
                    <Badge variant={sm.variant}>{sm.label}</Badge>
                    <Select
                      value={item.status}
                      onValueChange={(v) => handleStatusChange(item, v)}
                    >
                      <SelectTrigger className="h-7 text-xs w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">
                          <span className="flex items-center gap-1.5">
                            <CircleDot className="h-3 w-3 text-primary" /> New
                          </span>
                        </SelectItem>
                        <SelectItem value="reviewed">
                          <span className="flex items-center gap-1.5">
                            <Eye className="h-3 w-3 text-amber-600" /> Reviewed
                          </span>
                        </SelectItem>
                        <SelectItem value="resolved">
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3 w-3 text-green-600" /> Resolved
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <FeedbackDialog open={showSubmit} onClose={() => setShowSubmit(false)} />
    </div>
  );
}

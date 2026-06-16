import { useState } from "react";
import { MessageSquarePlus, Bug, Lightbulb, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useCreateFeedback } from "@workspace/api-client-react";

const TYPES = [
  { value: "bug", label: "Bug Report", icon: Bug, desc: "Something isn't working correctly" },
  { value: "improvement", label: "Suggestion", icon: Lightbulb, desc: "An idea to make the app better" },
] as const;

type FeedbackType = "bug" | "improvement";

interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
}

export function FeedbackDialog({ open, onClose }: FeedbackDialogProps) {
  const { toast } = useToast();
  const [type, setType] = useState<FeedbackType>("improvement");
  const [message, setMessage] = useState("");
  const create = useCreateFeedback();

  const handleSubmit = async () => {
    const trimmed = message.trim();
    if (!trimmed) return;
    create.mutate(
      { data: { type, message: trimmed, platform: "web" } },
      {
        onSuccess: () => {
          toast({ title: "Feedback sent — thanks!" });
          setMessage("");
          setType("improvement");
          onClose();
        },
        onError: () => {
          toast({ title: "Failed to send feedback", variant: "destructive" });
        },
      }
    );
  };

  const handleClose = () => {
    if (create.isPending) return;
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4" />
            Send Feedback
          </DialogTitle>
          <DialogDescription>
            Report a bug or suggest an improvement to the app.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-2">
            {TYPES.map(({ value, label, icon: Icon, desc }) => (
              <button
                key={value}
                onClick={() => setType(value)}
                className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                  type === value
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border hover:border-muted-foreground/50 text-muted-foreground"
                }`}
              >
                <Icon className={`h-4 w-4 ${type === value ? "text-primary" : ""}`} />
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs leading-tight">{desc}</span>
              </button>
            ))}
          </div>

          <Textarea
            placeholder={type === "bug" ? "Describe what happened and what you expected…" : "Describe your idea or improvement…"}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="resize-none"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!message.trim() || create.isPending}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            Send Feedback
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

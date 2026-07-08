import React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Download, Upload, X, FileText } from "lucide-react";
import {
  useUploadWordTemplate,
  useDeleteWordTemplate,
  getListTemplatesQueryKey,
} from "@workspace/api-client-react";
import type { Template } from "@workspace/api-client-react";
import { downloadSampleWordTemplate } from "@/lib/word-export";
import { useTemplates } from "@/lib/use-templates";
import { useQueryClient } from "@tanstack/react-query";

function TemplateWordCard({ template }: { template: Template }) {
  const queryClient = useQueryClient();
  const uploadMut = useUploadWordTemplate();
  const deleteMut = useDeleteWordTemplate();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const hasTemplate = !!template.hasWordTemplate;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListTemplatesQueryKey() });

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(",")[1];
      uploadMut.mutate(
        { id: template.id, data: { base64 } },
        { onSuccess: () => invalidate() }
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleClear = () => {
    deleteMut.mutate({ id: template.id }, { onSuccess: () => invalidate() });
  };

  return (
    <div className="flex items-start gap-4 p-4 rounded-lg border bg-card">
      <div className="flex-shrink-0 w-9 h-9 rounded-md bg-muted flex items-center justify-center">
        <FileText className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="font-medium text-sm">{template.name}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {hasTemplate ? "Custom .docx template uploaded" : "Using built-in sample template"}
            </p>
          </div>
          {hasTemplate && (
            <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
              Custom
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-3">
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            onClick={() => downloadSampleWordTemplate(template.name)}
          >
            <Download className="h-3.5 w-3.5" />
            Download sample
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
            {hasTemplate ? "Replace .docx" : "Upload .docx"}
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
              Clear
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleUpload}
      />
    </div>
  );
}

export default function WorkTemplatesSection() {
  const { data: templates, isLoading, isError } = useTemplates();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading templates…
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-destructive">Failed to load templates. Check your connection and refresh.</p>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Work Templates</CardTitle>
        <CardDescription>
          Upload a custom .docx file for each photo log template. The document uses{" "}
          <code className="font-mono bg-muted px-0.5 rounded text-xs">{"{variable}"}</code> placeholders
          that are filled in when you export a report. Download the sample to see all available variables.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {(templates ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground italic py-4 text-center">
            No photo log templates yet. Create one in Photo Log Templates first.
          </p>
        ) : (
          (templates ?? []).map((t) => (
            <TemplateWordCard key={t.id} template={t} />
          ))
        )}
      </CardContent>
    </Card>
  );
}

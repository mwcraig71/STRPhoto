import { useState, useRef, useCallback, useEffect } from "react";
import { Link } from "wouter";
import {
  useListStructureIds,
  useListPhotoLogsByStructure,
  useListPhotoEntries,
  useUpdatePhotoEntry,
  useCreatePhotoLog,
  getListPhotoEntriesQueryKey,
  getListStructureIdsQueryKey,
  getListPhotoLogsByStructureQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Upload, ImageIcon, ExternalLink, Loader2, FolderPlus,
  X, Check, Sparkles, Eye, EyeOff, Crop,
} from "lucide-react";
import { format } from "date-fns";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface PhotoQuality {
  sharpness: number;   // 0-100
  exposure: number;    // 0-100
  score: number;       // 0-100 combined
}

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  objectPath: string | null;
  uploading: boolean;
  error: boolean;
  assigned: boolean;
  hidden: boolean;
  quality: PhotoQuality | null;
  analyzingQuality: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Image quality analysis (Canvas API — runs entirely in-browser)
// ─────────────────────────────────────────────────────────────────────────────
function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function analyzeQuality(previewUrl: string): Promise<PhotoQuality> {
  const img = await loadImageElement(previewUrl);
  const MAX = 300;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Grayscale
  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  // Sharpness — variance of a 3×3 Laplacian
  let lapSum = 0, lapSumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const lap =
        4 * gray[y * w + x]
        - gray[(y - 1) * w + x]
        - gray[(y + 1) * w + x]
        - gray[y * w + (x - 1)]
        - gray[y * w + (x + 1)];
      lapSum += lap;
      lapSumSq += lap * lap;
      n++;
    }
  }
  const lapMean = lapSum / n;
  const lapVar = lapSumSq / n - lapMean * lapMean;
  // Variance in range [0, ~3000+] → normalise to 0-100, cap at 100
  const sharpness = Math.min(100, Math.sqrt(lapVar) * 1.5);

  // Exposure — mean brightness & clipping ratios
  let totalBright = 0;
  let overCount = 0;
  let underCount = 0;
  for (let i = 0; i < gray.length; i++) {
    totalBright += gray[i];
    if (gray[i] > 235) overCount++;
    if (gray[i] < 20) underCount++;
  }
  const meanBright = totalBright / gray.length;
  // Ideal mean ≈ 128; penalise deviation
  const brightScore = Math.max(0, 100 - Math.abs(meanBright - 128) * 0.6);
  const clippingPenalty = ((overCount + underCount) / gray.length) * 250;
  const exposure = Math.max(0, brightScore - clippingPenalty);

  const score = sharpness * 0.65 + exposure * 0.35;
  return { sharpness, exposure, score };
}

// ─────────────────────────────────────────────────────────────────────────────
// Upload helper
// ─────────────────────────────────────────────────────────────────────────────
async function uploadFile(file: File): Promise<string> {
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
  return objectPath as string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Crop Modal
// ─────────────────────────────────────────────────────────────────────────────
const RATIOS: { label: string; w: number; h: number }[] = [
  { label: "4:3", w: 4, h: 3 },
  { label: "3:2", w: 3, h: 2 },
  { label: "16:9", w: 16, h: 9 },
  { label: "1:1", w: 1, h: 1 },
  { label: "2:3", w: 2, h: 3 },
  { label: "3:4", w: 3, h: 4 },
];

function CropModal({
  photo,
  onClose,
  onCropped,
}: {
  photo: StagedPhoto;
  onClose: () => void;
  onCropped: (id: string, blob: Blob, objectPath: string) => void;
}) {
  const [ratioIdx, setRatioIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [cropBox, setCropBox] = useState({ x: 0, y: 0, w: 0, h: 0 }); // in canvas px
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ mx: number; my: number; cx: number; cy: number } | null>(null);
  const [applying, setApplying] = useState(false);

  const ratio = RATIOS[ratioIdx];

  // Load image once
  useEffect(() => {
    loadImageElement(photo.previewUrl).then((img) => {
      imgRef.current = img;
      setImgLoaded(true);
    });
  }, [photo.previewUrl]);

  // Compute initial centred crop box whenever canvas size or ratio changes
  const computeCropBox = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const cw = canvas.width;
    const ch = canvas.height;
    const r = ratio.w / ratio.h;
    let bw = cw;
    let bh = bw / r;
    if (bh > ch) { bh = ch; bw = bh * r; }
    setCropBox({ x: (cw - bw) / 2, y: (ch - bh) / 2, w: bw, h: bh });
  }, [ratio]);

  // Draw whenever cropBox or image changes
  useEffect(() => {
    if (!imgLoaded) return;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    // Size canvas to fit display area (max 640x480 for modal)
    const MAX_W = 600;
    const MAX_H = 420;
    const scale = Math.min(MAX_W / img.naturalWidth, MAX_H / img.naturalHeight, 1);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);

    computeCropBox();
  }, [imgLoaded, computeCropBox]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgLoaded) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Dark overlay outside crop
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Clear inside crop (show image)
    ctx.clearRect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
    ctx.drawImage(
      img,
      (cropBox.x / canvas.width) * img.naturalWidth,
      (cropBox.y / canvas.height) * img.naturalHeight,
      (cropBox.w / canvas.width) * img.naturalWidth,
      (cropBox.h / canvas.height) * img.naturalHeight,
      cropBox.x, cropBox.y, cropBox.w, cropBox.h
    );

    // Crop border
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);

    // Rule-of-thirds grid
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cropBox.x + (cropBox.w / 3) * i, cropBox.y);
      ctx.lineTo(cropBox.x + (cropBox.w / 3) * i, cropBox.y + cropBox.h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cropBox.x, cropBox.y + (cropBox.h / 3) * i);
      ctx.lineTo(cropBox.x + cropBox.w, cropBox.y + (cropBox.h / 3) * i);
      ctx.stroke();
    }
  }, [cropBox, imgLoaded]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    // Check if inside crop box
    if (mx >= cropBox.x && mx <= cropBox.x + cropBox.w && my >= cropBox.y && my <= cropBox.y + cropBox.h) {
      setDragging(true);
      dragStart.current = { mx, my, cx: cropBox.x, cy: cropBox.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStart.current) return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const dx = mx - dragStart.current.mx;
    const dy = my - dragStart.current.my;
    const nx = Math.max(0, Math.min(canvas.width - cropBox.w, dragStart.current.cx + dx));
    const ny = Math.max(0, Math.min(canvas.height - cropBox.h, dragStart.current.cy + dy));
    setCropBox((prev) => ({ ...prev, x: nx, y: ny }));
  };

  const handleMouseUp = () => setDragging(false);

  const handleApply = async () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    setApplying(true);
    try {
      // Create cropped image at native resolution
      const scaleX = img.naturalWidth / canvas.width;
      const scaleY = img.naturalHeight / canvas.height;
      const out = document.createElement("canvas");
      out.width = Math.round(cropBox.w * scaleX);
      out.height = Math.round(cropBox.h * scaleY);
      const octx = out.getContext("2d")!;
      octx.drawImage(
        img,
        cropBox.x * scaleX,
        cropBox.y * scaleY,
        cropBox.w * scaleX,
        cropBox.h * scaleY,
        0, 0, out.width, out.height
      );
      const blob = await new Promise<Blob>((res, rej) =>
        out.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.92)
      );
      const croppedFile = new File([blob], photo.file.name.replace(/\.[^.]+$/, "_cropped.jpg"), { type: "image/jpeg" });
      const objectPath = await uploadFile(croppedFile);
      onCropped(photo.id, blob, objectPath);
    } catch (err) {
      console.error("Crop failed", err);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crop className="h-4 w-4" /> Crop Photo
          </DialogTitle>
        </DialogHeader>

        {/* Ratio selector */}
        <div className="flex gap-2 flex-wrap">
          {RATIOS.map((r, i) => (
            <button
              key={r.label}
              onClick={() => setRatioIdx(i)}
              className={`px-3 py-1 text-sm rounded-md border font-medium transition-colors
                ${i === ratioIdx ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50 hover:bg-muted/30"}`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Canvas */}
        <div className="flex items-center justify-center bg-black/10 rounded-lg overflow-hidden min-h-[200px]">
          {!imgLoaded ? (
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          ) : (
            <canvas
              ref={canvasRef}
              className="cursor-move max-w-full"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            />
          )}
        </div>
        <p className="text-xs text-muted-foreground text-center">Drag the crop area to reposition. The cropped image will replace the staged photo.</p>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={applying}>Cancel</Button>
          <Button onClick={handleApply} disabled={applying || !imgLoaded}>
            {applying ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Applying…</> : "Apply Crop"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Quality badge
// ─────────────────────────────────────────────────────────────────────────────
function QualityBadge({ q }: { q: PhotoQuality }) {
  const score = Math.round(q.score);
  const color = score >= 70 ? "text-green-600" : score >= 45 ? "text-amber-500" : "text-destructive";
  return (
    <div className={`absolute bottom-0 left-0 right-0 text-[9px] font-bold text-center leading-none pb-0.5 bg-black/50 ${color}`}>
      {score}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Drop Zone
// ─────────────────────────────────────────────────────────────────────────────
function DropZone({
  staged,
  onFiles,
  onAssign,
  onRemove,
  onAutoSelect,
  onCropRequest,
  showHidden,
  onToggleShowHidden,
}: {
  staged: StagedPhoto[];
  onFiles: (files: File[]) => void;
  onAssign: (photo: StagedPhoto) => void;
  onRemove: (id: string) => void;
  onAutoSelect: () => void;
  onCropRequest: (photo: StagedPhoto) => void;
  showHidden: boolean;
  onToggleShowHidden: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
      if (files.length) onFiles(files);
    },
    [onFiles]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length) onFiles(files);
    e.target.value = "";
  };

  const visiblePhotos = showHidden ? staged : staged.filter((p) => !p.hidden);
  const hiddenCount = staged.filter((p) => p.hidden).length;
  const unassigned = staged.filter((p) => !p.assigned && !p.hidden);
  const allAnalyzed = staged.length >= 2 && staged.every((p) => !p.analyzingQuality && (p.quality || p.error));

  return (
    <Card className="shadow-xs border-primary/20">
      <CardContent className="p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Photo Drop Zone
          </span>
          <div className="flex items-center gap-2">
            {hiddenCount > 0 && (
              <button
                onClick={onToggleShowHidden}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showHidden ? "Hide rejected" : `Show ${hiddenCount} hidden`}
              </button>
            )}
            {allAnalyzed && (
              <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={onAutoSelect}>
                <Sparkles className="h-3.5 w-3.5" />
                Auto-select best
              </Button>
            )}
            {unassigned.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {unassigned.length} waiting · click to assign to next row
              </span>
            )}
            {unassigned.length === 0 && staged.length > 0 && hiddenCount === 0 && (
              <span className="text-xs text-green-600 font-medium">All photos assigned</span>
            )}
          </div>
        </div>

        {/* Drop target */}
        <div
          className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed transition-colors cursor-pointer
            ${dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/20"}`}
          style={{ minHeight: staged.length === 0 ? 100 : 52 }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
        >
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleInputChange} />
          {staged.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-2 text-muted-foreground select-none">
              <Upload className="h-6 w-6 opacity-50" />
              <span className="text-sm">Drop photos here or click to browse</span>
              <span className="text-xs opacity-60">Accepts multiple images at once</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 py-2 text-xs text-muted-foreground select-none">
              <Upload className="h-3.5 w-3.5" />
              <span>Drop more photos</span>
            </div>
          )}
        </div>

        {/* Thumbnail strip */}
        {staged.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {visiblePhotos.map((photo) => (
              <div
                key={photo.id}
                className={`relative group rounded-lg overflow-hidden border-2 transition-all select-none
                  ${photo.hidden
                    ? "border-dashed border-muted-foreground/30 opacity-40"
                    : photo.assigned
                    ? "border-green-500/40 opacity-50 cursor-default"
                    : photo.error
                    ? "border-destructive/60 cursor-default"
                    : photo.uploading || photo.analyzingQuality
                    ? "border-primary/30 cursor-wait"
                    : "border-primary/30 hover:border-primary cursor-pointer hover:shadow-md hover:scale-105"
                  }`}
                style={{ width: 72, height: 72 }}
                onClick={() => !photo.assigned && !photo.uploading && !photo.error && !photo.analyzingQuality && !photo.hidden && photo.objectPath && onAssign(photo)}
                title={
                  photo.hidden ? "Hidden (rejected by auto-select)" :
                  photo.assigned ? "Assigned" :
                  photo.uploading ? "Uploading…" :
                  photo.analyzingQuality ? "Analysing…" :
                  photo.error ? "Upload failed" :
                  photo.quality ? `Score: ${Math.round(photo.quality.score)} | Sharpness: ${Math.round(photo.quality.sharpness)} | Exposure: ${Math.round(photo.quality.exposure)}` :
                  `Assign: ${photo.file.name}`
                }
              >
                <img src={photo.previewUrl} alt={photo.file.name} className="w-full h-full object-cover" />

                {/* State overlays */}
                {(photo.uploading || photo.analyzingQuality) && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 text-white animate-spin" />
                  </div>
                )}
                {photo.assigned && !photo.uploading && (
                  <div className="absolute inset-0 bg-green-500/20 flex items-center justify-center">
                    <Check className="h-5 w-5 text-green-600" />
                  </div>
                )}
                {photo.error && (
                  <div className="absolute inset-0 bg-destructive/20 flex items-center justify-center">
                    <span className="text-[10px] text-destructive font-bold px-1 text-center">Failed</span>
                  </div>
                )}

                {/* Quality badge */}
                {photo.quality && !photo.uploading && !photo.assigned && (
                  <QualityBadge q={photo.quality} />
                )}

                {/* Hover actions */}
                {!photo.uploading && !photo.analyzingQuality && !photo.assigned && !photo.error && (
                  <div className="absolute top-0.5 left-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      className="rounded bg-black/60 text-white p-0.5"
                      onClick={(e) => { e.stopPropagation(); onCropRequest(photo); }}
                      title="Crop"
                    >
                      <Crop className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {!photo.uploading && (
                  <div className="absolute top-0.5 right-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      className="rounded-full bg-black/60 text-white p-0.5"
                      onClick={(e) => { e.stopPropagation(); onRemove(photo.id); }}
                      title="Remove"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Auto-select info */}
        {staged.length >= 2 && !allAnalyzed && staged.some((p) => p.analyzingQuality) && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Loader2 className="h-3 w-3 animate-spin" /> Analysing photo quality…
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Photo thumbnail cell (in table)
// ─────────────────────────────────────────────────────────────────────────────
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
      const objectPath = await uploadFile(file);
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
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      {uploading ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : imgSrc ? (
        <>
          <img src={imgSrc} alt={entry.description || "photo"} className="w-full h-full object-cover rounded" />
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

// ─────────────────────────────────────────────────────────────────────────────
// Log entries (table rows for one log)
// ─────────────────────────────────────────────────────────────────────────────
function LogEntries({
  log,
  pendingAssign,
  onAssigned,
}: {
  log: any;
  pendingAssign: StagedPhoto | null;
  onAssigned: (entryId: number) => void;
}) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const { data: entries, isLoading } = useListPhotoEntries(log.id, {
    query: { enabled: true, queryKey: getListPhotoEntriesQueryKey(log.id) },
  });

  const handleRowClick = (entry: any) => {
    if (!pendingAssign?.objectPath) return;
    updateEntry.mutate(
      { logId: log.id, id: entry.id, data: { photoUrl: pendingAssign.objectPath } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(log.id) });
          onAssigned(entry.id);
        },
      }
    );
  };

  if (isLoading) {
    return (
      <TableRow>
        <TableCell colSpan={6} className="text-center py-4 text-muted-foreground">Loading entries…</TableCell>
      </TableRow>
    );
  }
  if (!entries || entries.length === 0) {
    return (
      <TableRow>
        <TableCell colSpan={6} className="text-center py-3 text-muted-foreground italic text-sm">
          No entries in {log.title}
        </TableCell>
      </TableRow>
    );
  }

  return (
    <>
      <TableRow className="bg-primary/5 hover:bg-primary/5 pointer-events-none select-none">
        <TableCell colSpan={6} className="py-1.5 px-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-widest text-primary/70">
              {log.title || "Untitled"}
            </span>
            {log.date && <span className="text-xs text-muted-foreground">{format(new Date(log.date), "MMM d, yyyy")}</span>}
            {log.state && <Badge variant="outline" className="text-xs py-0">{log.state}</Badge>}
            <Link href={`/logs/${log.id}`} className="ml-auto pointer-events-auto flex items-center gap-1 text-xs text-primary hover:underline">
              Open Log <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </TableCell>
      </TableRow>
      {entries.map((entry) => {
        const isTarget = !!pendingAssign && !entry.photoUrl;
        return (
          <TableRow
            key={entry.id}
            className={`transition-colors ${isTarget ? "bg-primary/10 hover:bg-primary/20 cursor-pointer ring-1 ring-inset ring-primary/30" : "hover:bg-muted/30"}`}
            onClick={() => isTarget && handleRowClick(entry)}
            title={isTarget ? `Assign "${pendingAssign!.file.name}" to this row` : undefined}
          >
            <TableCell className="p-2"><PhotoCell entry={entry} logId={log.id} /></TableCell>
            <TableCell className="p-2 font-mono text-sm text-muted-foreground w-20">{entry.photoNumber || "—"}</TableCell>
            <TableCell className="p-2 text-sm font-medium w-32">{entry.category || ""}</TableCell>
            <TableCell className="p-2 text-sm max-w-xs">
              {entry.description || <span className="text-muted-foreground italic">No description</span>}
            </TableCell>
            <TableCell className="p-2 text-sm text-muted-foreground w-36">{entry.looking || entry.location || ""}</TableCell>
            <TableCell className="p-2 w-24">
              {entry.photoUrl ? (
                <a href={`/api/storage${entry.photoUrl}`} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}>
                  View <ExternalLink className="h-3 w-3" />
                </a>
              ) : isTarget ? (
                <span className="text-xs text-primary font-medium animate-pulse">Click to assign</span>
              ) : (
                <span className="text-xs text-muted-foreground">No photo</span>
              )}
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────
export default function PhotosWorking() {
  const queryClient = useQueryClient();
  const { data: structureIds, isLoading: idsLoading } = useListStructureIds();
  const createLog = useCreatePhotoLog();

  const [selectedStructureId, setSelectedStructureId] = useState<string>("");
  const [selectedLogIds, setSelectedLogIds] = useState<Set<number>>(new Set());

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newStructureInput, setNewStructureInput] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [staged, setStaged] = useState<StagedPhoto[]>([]);
  const [pendingAssign, setPendingAssign] = useState<StagedPhoto | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [cropTarget, setCropTarget] = useState<StagedPhoto | null>(null);

  const { data: logs, isLoading: logsLoading } = useListPhotoLogsByStructure(
    selectedStructureId,
    { query: { enabled: !!selectedStructureId } }
  );

  const handleStructureChange = (val: string) => {
    setSelectedStructureId(val);
    setSelectedLogIds(new Set());
  };

  const prevLogsRef = useRef<number[]>([]);
  if (logs && logs.length > 0) {
    const currentIds = logs.map((l) => l.id);
    if (JSON.stringify(currentIds) !== JSON.stringify(prevLogsRef.current)) {
      prevLogsRef.current = currentIds;
      if (selectedLogIds.size === 0) {
        setTimeout(() => setSelectedLogIds(new Set(currentIds)), 0);
      }
    }
  }

  const activeLogs = logs?.filter((l) => selectedLogIds.has(l.id)) ?? [];

  const toggleLog = (id: number) => {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Create new working folder
  const handleCreateFolder = () => {
    const structureId = newStructureInput.trim();
    setIsCreating(true);
    createLog.mutate(
      { data: { title: structureId ? `${structureId} Inspection` : "New Inspection", structureId: structureId || undefined, date: new Date().toISOString().split("T")[0] } },
      {
        onSuccess: (log) => {
          queryClient.invalidateQueries({ queryKey: getListStructureIdsQueryKey() });
          if (structureId) queryClient.invalidateQueries({ queryKey: getListPhotoLogsByStructureQueryKey(structureId) });
          setNewFolderOpen(false);
          setIsCreating(false);
          setNewStructureInput("");
          if (structureId) { setSelectedStructureId(structureId); setSelectedLogIds(new Set([log.id])); }
        },
        onError: () => setIsCreating(false),
      }
    );
  };

  // Handle files dropped / selected
  const handleFiles = useCallback(async (files: File[]) => {
    const newPhotos: StagedPhoto[] = files.map((file) => ({
      id: `${Date.now()}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      objectPath: null,
      uploading: true,
      error: false,
      assigned: false,
      hidden: false,
      quality: null,
      analyzingQuality: false,
    }));

    setStaged((prev) => [...prev, ...newPhotos]);

    for (const photo of newPhotos) {
      // Upload
      uploadFile(photo.file)
        .then((objectPath) => {
          setStaged((prev) =>
            prev.map((p) => p.id === photo.id ? { ...p, uploading: false, objectPath, analyzingQuality: true } : p)
          );
          // Analyse quality after upload resolves
          return analyzeQuality(photo.previewUrl).then((quality) => {
            setStaged((prev) =>
              prev.map((p) => p.id === photo.id ? { ...p, analyzingQuality: false, quality } : p)
            );
          });
        })
        .catch(() => {
          setStaged((prev) =>
            prev.map((p) => p.id === photo.id ? { ...p, uploading: false, analyzingQuality: false, error: true } : p)
          );
        });
    }
  }, []);

  // Auto-select best photos: group consecutive pairs, hide the lower-scored one
  const handleAutoSelect = useCallback(() => {
    setStaged((prev) => {
      const eligible = prev.filter((p) => !p.assigned && !p.error && p.quality);
      if (eligible.length < 2) return prev;

      const toHide = new Set<string>();
      // Group into consecutive pairs
      for (let i = 0; i < eligible.length - 1; i += 2) {
        const a = eligible[i];
        const b = eligible[i + 1];
        if (a.quality && b.quality) {
          if (a.quality.score >= b.quality.score) {
            toHide.add(b.id);
          } else {
            toHide.add(a.id);
          }
        }
      }
      return prev.map((p) => toHide.has(p.id) ? { ...p, hidden: true } : p);
    });
  }, []);

  const handleStagedClick = (photo: StagedPhoto) => {
    setPendingAssign((prev) => prev?.id === photo.id ? null : photo);
  };

  const handleAssigned = (_entryId: number) => {
    if (!pendingAssign) return;
    setStaged((prev) => prev.map((p) => p.id === pendingAssign.id ? { ...p, assigned: true } : p));
    setPendingAssign(null);
  };

  const handleRemoveStaged = (id: string) => {
    setStaged((prev) => {
      const photo = prev.find((p) => p.id === id);
      if (photo) URL.revokeObjectURL(photo.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
    if (pendingAssign?.id === id) setPendingAssign(null);
  };

  const handleCropped = (id: string, _blob: Blob, objectPath: string) => {
    setStaged((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        URL.revokeObjectURL(p.previewUrl);
        // Build a new preview from the updated objectPath via API
        return { ...p, objectPath, previewUrl: `/api/storage${objectPath}` };
      })
    );
    setCropTarget(null);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-muted-foreground hover:text-foreground text-sm font-medium transition-colors">
            ← Dashboard
          </Link>
          <div className="h-4 w-px bg-border" />
          <h1 className="text-lg font-bold">Photos Working View</h1>
        </div>
        <Button variant="outline" size="sm" className="gap-2" onClick={() => { setNewStructureInput(selectedStructureId); setNewFolderOpen(true); }}>
          <FolderPlus className="h-4 w-4" />
          New Working Folder
        </Button>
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
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Photo Logs ({logs.length})</span>
                    <button onClick={() => setSelectedLogIds(new Set(logs.map((l) => l.id)))} className="text-xs text-primary hover:underline">All</button>
                    <span className="text-muted-foreground text-xs">/</span>
                    <button onClick={() => setSelectedLogIds(new Set())} className="text-xs text-primary hover:underline">None</button>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {logs.map((log) => (
                      <label key={log.id} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox checked={selectedLogIds.has(log.id)} onCheckedChange={() => toggleLog(log.id)} />
                        <span className="text-sm">{log.title || `Log #${log.id}`}</span>
                        {log.date && <span className="text-xs text-muted-foreground">({format(new Date(log.date), "M/d/yy")})</span>}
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
                Showing <strong>{activeLogs.length}</strong> log{activeLogs.length !== 1 ? "s" : ""} for <strong>{selectedStructureId}</strong>.
                {pendingAssign
                  ? <> <span className="text-primary font-medium">Photo selected — click a highlighted row to assign it.</span></>
                  : <> Drop photos below, click a thumbnail to assign it to a row.</>
                }
              </p>
            )}
          </CardContent>
        </Card>

        {/* Drop zone */}
        {selectedStructureId && (
          <DropZone
            staged={staged}
            onFiles={handleFiles}
            onAssign={handleStagedClick}
            onRemove={handleRemoveStaged}
            onAutoSelect={handleAutoSelect}
            onCropRequest={(photo) => setCropTarget(photo)}
            showHidden={showHidden}
            onToggleShowHidden={() => setShowHidden((v) => !v)}
          />
        )}

        {/* Table */}
        {!selectedStructureId ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            Select a structure ID above, or create a new working folder.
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
                    <LogEntries key={log.id} log={log} pendingAssign={pendingAssign} onAssigned={handleAssigned} />
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}
      </main>

      {/* New Working Folder dialog */}
      <Dialog open={newFolderOpen} onOpenChange={(o) => { if (!o) { setNewFolderOpen(false); setNewStructureInput(""); } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>New Working Folder</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3 py-1">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-structure-id">Structure ID</Label>
              <Input
                id="new-structure-id"
                placeholder="e.g. 88-2IDP5044"
                value={newStructureInput}
                onChange={(e) => setNewStructureInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !isCreating && handleCreateFolder()}
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">Creates a new photo log with this structure ID and adds it to the dropdown.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setNewFolderOpen(false); setNewStructureInput(""); }} disabled={isCreating}>Cancel</Button>
            <Button onClick={handleCreateFolder} disabled={isCreating || !newStructureInput.trim()}>
              {isCreating ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Crop modal */}
      {cropTarget && (
        <CropModal
          photo={cropTarget}
          onClose={() => setCropTarget(null)}
          onCropped={handleCropped}
        />
      )}
    </div>
  );
}

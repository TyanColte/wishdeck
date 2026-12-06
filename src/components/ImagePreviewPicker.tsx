"use client";

import { useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Upload } from "lucide-react";

export function findClipboardImageFile(
  data: DataTransfer | null | undefined
): File | null {
  if (!data) return null;
  for (const item of Array.from(data.items || [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  for (const file of Array.from(data.files || [])) {
    if (file.type.startsWith("image/")) {
      return file;
    }
  }
  return null;
}

export async function uploadImageFile(
  file: File
): Promise<{ imageUrl?: string; error?: string }> {
  const form = new FormData();
  form.append("file", file);
  try {
    const res = await fetch("/api/images/upload", {
      method: "POST",
      body: form,
    });
    const data = (await res.json()) as { imageUrl?: string; error?: string };
    if (!res.ok || !data.imageUrl) {
      return { error: data.error || "Could not upload image" };
    }
    return { imageUrl: data.imageUrl };
  } catch {
    return { error: "Network error while uploading image" };
  }
}

interface ImagePreviewPickerProps {
  imageUrl: string;
  imageCandidates: string[];
  title: string;
  scraping: boolean;
  uploading: boolean;
  onSelectImage: (url: string) => void;
  onUploadFile: (file: File) => void;
  sizeClassName?: string;
}

export function ImagePreviewPicker({
  imageUrl,
  imageCandidates,
  title,
  scraping,
  uploading,
  onSelectImage,
  onUploadFile,
  sizeClassName = "aspect-square w-full",
}: ImagePreviewPickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = findClipboardImageFile(e.dataTransfer);
          if (file) onUploadFile(file);
        }}
        className={`relative flex items-center justify-center overflow-hidden rounded-xl border bg-surface-2 transition ${sizeClassName} ${
          dragOver ? "border-accent ring-2 ring-accent/30" : "border-border"
        }`}
      >
        {scraping || uploading ? (
          <Loader2 className="h-6 w-6 animate-spin text-muted" />
        ) : imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={title || "Item preview"}
            className="h-full w-full object-contain p-1"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 p-2 text-center text-muted/70">
            <ImageIcon className="h-7 w-7" />
            <span className="text-[10px] leading-tight">
              Drop or paste photo
            </span>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <button
        type="button"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2/70 px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-2 disabled:opacity-50"
      >
        <Upload className="h-3.5 w-3.5 text-accent" />
        {uploading ? "Uploading..." : "Upload Photo"}
      </button>

      {imageCandidates.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {imageCandidates.map((cand) => (
            <button
              key={cand}
              type="button"
              onClick={() => onSelectImage(cand)}
              className={`h-8 w-8 overflow-hidden rounded-md border transition ${
                imageUrl === cand
                  ? "border-accent ring-2 ring-accent/40"
                  : "border-border opacity-70 hover:opacity-100"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cand} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

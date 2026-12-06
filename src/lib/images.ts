import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ensureDataDirs, getDb, getImagesDir } from "@/lib/db";
import { safeFetch, SsrfBlockedError } from "@/lib/ssrf";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_PATH_REGEX =
  /^\/api\/images\/([a-f0-9]{32}\.(?:jpg|jpeg|png|webp|gif|avif))$/;

export class InvalidImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidImageError";
  }
}

export function sniffImageExt(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "png";
  }
  // GIF
  if (buf.subarray(0, 4).toString("ascii") === "GIF8") return "gif";
  // WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  // AVIF
  const ftyp = buf.subarray(4, 12).toString("ascii");
  if (ftyp.includes("ftypavif") || ftyp.includes("ftypavis")) return "avif";
  return null;
}

export function saveImageBuffer(
  buffer: Buffer,
  contentType = ""
): string {
  if (buffer.length === 0) {
    throw new InvalidImageError("Image file is empty");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new InvalidImageError("Image must be 5 MB or smaller");
  }

  const normalizedMime = contentType.split(";")[0].trim().toLowerCase();
  if (normalizedMime === "image/svg+xml") {
    throw new InvalidImageError("SVG images are not allowed");
  }

  const ext = sniffImageExt(buffer);
  if (!ext) {
    throw new InvalidImageError(
      "Unsupported image format (use PNG, JPEG, WebP, GIF, or AVIF)"
    );
  }

  ensureDataDirs();
  const hash = crypto.createHash("md5").update(buffer).digest("hex");
  const filename = `${hash}.${ext}`;
  const destPath = path.join(getImagesDir(), filename);
  if (!fs.existsSync(destPath)) {
    fs.writeFileSync(destPath, buffer);
  }

  return `/api/images/${filename}`;
}

export async function cacheRemoteImage(imageUrl: string): Promise<string> {
  const trimmed = imageUrl.trim();
  if (!trimmed) return "";
  if (IMAGE_PATH_REGEX.test(trimmed)) return trimmed;

  try {
    const { response, buffer } = await safeFetch(
      trimmed,
      {
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36",
        },
      },
      {
        maxRedirects: 4,
        maxBytes: MAX_IMAGE_BYTES,
        timeoutMs: 8000,
      }
    );

    if (!response.ok || buffer.length === 0) {
      return trimmed;
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.toLowerCase().includes("svg")) {
      return "";
    }

    try {
      return saveImageBuffer(buffer, contentType);
    } catch {
      return trimmed;
    }
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      return "";
    }
    return trimmed;
  }
}

export async function cleanupUnusedImages(imageUrls: string[]): Promise<void> {
  const urlToFilename = new Map<string, string>();
  for (const rawUrl of imageUrls) {
    const match = rawUrl.match(IMAGE_PATH_REGEX);
    if (match && !urlToFilename.has(rawUrl)) {
      urlToFilename.set(rawUrl, match[1]);
    }
  }
  if (urlToFilename.size === 0) return;

  try {
    const candidates = Array.from(urlToFilename.keys());
    const placeholders = candidates.map(() => "?").join(", ");
    const db = getDb();
    const stillUsedRows = db
      .prepare(
        `SELECT DISTINCT image_url FROM items WHERE image_url IN (${placeholders})`
      )
      .all(...candidates) as Array<{ image_url: string }>;

    const stillUsed = new Set(stillUsedRows.map((r) => r.image_url));
    const imagesDir = getImagesDir();
    const unlinkPromises: Array<Promise<void>> = [];

    for (const [url, filename] of urlToFilename) {
      if (!stillUsed.has(url)) {
        const targetPath = path.join(imagesDir, filename);
        unlinkPromises.push(
          fs.promises.unlink(targetPath).catch((err) => {
            if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
              throw err;
            }
          })
        );
      }
    }

    if (unlinkPromises.length > 0) {
      await Promise.allSettled(unlinkPromises);
    }
  } catch {
    // Non-fatal cleanup failure
  }
}

export function cleanupUnusedImage(imageUrl: string): void {
  void cleanupUnusedImages([imageUrl]);
}

export const IMAGE_CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

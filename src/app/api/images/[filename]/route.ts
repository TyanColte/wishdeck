import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getImagesDir } from "@/lib/db";
import { IMAGE_CONTENT_TYPES } from "@/lib/images";

const SAFE_FILENAME_RE = /^[a-f0-9]{32}\.(jpg|jpeg|png|webp|gif|avif)$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const match = filename.match(SAFE_FILENAME_RE);
  if (!match) {
    return new NextResponse("Not found", { status: 404 });
  }

  const ext = match[1];
  const filePath = path.join(getImagesDir(), filename);
  let buffer: Buffer;
  try {
    buffer = await fs.promises.readFile(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return new NextResponse("Not found", { status: 404 });
    }
    throw err;
  }

  const contentType = IMAGE_CONTENT_TYPES[ext] || "application/octet-stream";

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

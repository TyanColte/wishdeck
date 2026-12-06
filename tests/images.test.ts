import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  InvalidImageError,
  MAX_IMAGE_BYTES,
  saveImageBuffer,
} from "@/lib/images";

describe("Local image upload & magic-byte validation", () => {
  let tempDataDir: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.DATA_DIR;
    tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wishdeck-img-test-"));
    process.env.DATA_DIR = tempDataDir;
  });

  afterEach(() => {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  });

  it("saves valid PNG and JPEG buffers by magic bytes regardless of declared mime", () => {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const pngUrl = saveImageBuffer(pngHeader, "image/png");
    expect(pngUrl).toMatch(/^\/api\/images\/[a-f0-9]{32}\.png$/);
    expect(
      fs.existsSync(path.join(tempDataDir, "images", path.basename(pngUrl)))
    ).toBe(true);

    const jpgHeader = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const jpgUrl = saveImageBuffer(jpgHeader, "application/octet-stream");
    expect(jpgUrl).toMatch(/^\/api\/images\/[a-f0-9]{32}\.jpg$/);
  });

  it("rejects SVG, non-image buffers, and oversized files", () => {
    expect(() =>
      saveImageBuffer(Buffer.from("<svg></svg>"), "image/svg+xml")
    ).toThrow(InvalidImageError);

    expect(() =>
      saveImageBuffer(Buffer.from("<html>not an image</html>"), "image/png")
    ).toThrow(InvalidImageError);

    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    expect(() => saveImageBuffer(oversized, "image/png")).toThrow(
      InvalidImageError
    );
  });
});

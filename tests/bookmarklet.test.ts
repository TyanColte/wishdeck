import { describe, expect, it } from "vitest";
import {
  buildBookmarkletCode,
  DEFAULT_IOS_SHORTCUT_URL,
  resolveShortcutImportUrl,
  sanitizeShortcutImportUrl,
} from "@/lib/bookmarklet";

describe("Bookmarklet code", () => {
  it("builds valid bookmarklet JavaScript with auto-closing popup params, Amazon selectors, and JSON-LD image support", () => {
    const code = buildBookmarkletCode("https://wishdeck.example.com/");
    expect(code.startsWith("javascript:")).toBe(true);
    expect(code).toContain("https://wishdeck.example.com/share");
    expect(code).toContain("contentUrl");
    expect(code).toContain("contentURL");
    expect(code).toContain("#productTitle");
    expect(code).toContain("#landingImage");
    expect(code).toContain(".a-offscreen");
    expect(code).toContain("chat history");
    expect(code).toContain("prime|rufus|logo");
    expect(code).toContain("popup");
    expect(code).toContain("wishdeck_quick_add");
    expect(code).toContain("popup=yes");

    const jsBody = code.slice("javascript:".length);
    expect(() => new Function(jsBody)).not.toThrow();
  });

  it("safely serializes and falls back when origin contains quotes or non-http schemes", () => {
    for (const badOrigin of [
      "not'a\"valid-origin",
      "javascript:alert(1)",
      "ftp://example.com",
    ]) {
      const code = buildBookmarkletCode(badOrigin);
      expect(code).toContain('"http://localhost:3040/share"');
      expect(code).not.toContain("alert(1)");
      const jsBody = code.slice("javascript:".length);
      expect(() => new Function(jsBody)).not.toThrow();
    }

    const quotedOriginCode = buildBookmarkletCode("https://example.com';alert(1)//");
    expect(quotedOriginCode).toContain('new URL("https://example.com\';alert(1)/share")');
    expect(quotedOriginCode).not.toContain("new URL('");
    expect(() => new Function(quotedOriginCode.slice("javascript:".length))).not.toThrow();

    const httpsCode = buildBookmarkletCode("https://wishdeck.example.com:8443/path/");
    expect(httpsCode).toContain('"https://wishdeck.example.com:8443/share"');
    expect(() => new Function(httpsCode.slice("javascript:".length))).not.toThrow();
  });

  it("validates optional HTTPS iCloud shortcut import URLs strictly", () => {
    expect(
      sanitizeShortcutImportUrl("  https://www.icloud.com/shortcuts/abc123def  ")
    ).toBe("https://www.icloud.com/shortcuts/abc123def");

    for (const invalid of [
      "",
      "   ",
      null,
      undefined,
      "http://www.icloud.com/shortcuts/abc123",
      "javascript:alert(1)",
      "shortcuts://import-shortcut",
      "not-a-url",
    ]) {
      expect(sanitizeShortcutImportUrl(invalid)).toBeNull();
    }
  });

  it("falls back to DEFAULT_IOS_SHORTCUT_URL unless overridden or explicitly disabled", () => {
    expect(resolveShortcutImportUrl(undefined)).toBe(DEFAULT_IOS_SHORTCUT_URL);
    expect(resolveShortcutImportUrl(null)).toBe(DEFAULT_IOS_SHORTCUT_URL);
    expect(resolveShortcutImportUrl("   ")).toBe(DEFAULT_IOS_SHORTCUT_URL);

    for (const disabled of ["none", "NONE", "off", "false", "disabled"]) {
      expect(resolveShortcutImportUrl(disabled)).toBeNull();
    }

    expect(
      resolveShortcutImportUrl("  https://www.icloud.com/shortcuts/custom123  ")
    ).toBe("https://www.icloud.com/shortcuts/custom123");
    expect(
      resolveShortcutImportUrl("http://www.icloud.com/shortcuts/custom123")
    ).toBeNull();
    expect(resolveShortcutImportUrl("javascript:alert(1)")).toBeNull();
  });
});

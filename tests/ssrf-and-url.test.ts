import dns from "node:dns";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertSafeUrl,
  isPrivateIp,
  parseIpv6ToBytes,
  safeFetch,
  SsrfBlockedError,
  UNIFORM_SSRF_MESSAGE,
} from "@/lib/ssrf";
import {
  extractSharedPayload,
  extractUrlFromText,
  inferStoreName,
  inferTitleFromUrl,
} from "@/lib/url-extract";

describe("SSRF guards", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses compressed, full-hextet, and IPv4-embedded IPv6 literals to 16 bytes", () => {
    const loopbackFull = parseIpv6ToBytes("0:0:0:0:0:0:0:1");
    expect(loopbackFull).toBeInstanceOf(Uint8Array);
    expect(loopbackFull?.length).toBe(16);
    expect(loopbackFull?.[15]).toBe(1);

    const nat64 = parseIpv6ToBytes("64:ff9b::127.0.0.1");
    expect(Array.from(nat64 || [])).toEqual([
      0x00, 0x64, 0xff, 0x9b, 0, 0, 0, 0, 0, 0, 0, 0, 127, 0, 0, 1,
    ]);

    expect(parseIpv6ToBytes("1::2::3")).toBeNull();
    expect(parseIpv6ToBytes("not-an-ip")).toBeNull();
  });

  it("blocks private, loopback, metadata, link-local, and special-use IPv6 IPs", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.1")).toBe(true);
    expect(isPrivateIp("172.16.0.5")).toBe(true);
    expect(isPrivateIp("192.168.1.50")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("100.64.1.2")).toBe(true);
    expect(isPrivateIp("0.0.0.0")).toBe(true);
    expect(isPrivateIp("::")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("0:0:0:0:0:0:0:1")).toBe(true);
    expect(isPrivateIp("::7f00:1")).toBe(true);
    expect(isPrivateIp("64:ff9b::127.0.0.1")).toBe(true);
    expect(isPrivateIp("64:ff9b:1::1")).toBe(true);
    expect(isPrivateIp("100::1")).toBe(true);
    expect(isPrivateIp("2001:0:4136:e378:8000:63bf:3fff:fdd2")).toBe(true);
    expect(isPrivateIp("2001:10::1")).toBe(true);
    expect(isPrivateIp("2001:20::1")).toBe(true);
    expect(isPrivateIp("2001:db8::1")).toBe(true);
    expect(isPrivateIp("2002:7f00:0001::")).toBe(true);
    expect(isPrivateIp("fc00::1")).toBe(true);
    expect(isPrivateIp("fe80::1")).toBe(true);
    expect(isPrivateIp("fec0::1")).toBe(true);
    expect(isPrivateIp("ff02::1")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIp("::ffff:7f00:1")).toBe(true);
    expect(isPrivateIp("::ffff:192.168.1.1")).toBe(true);
  });

  it("allows public routable IPs", () => {
    expect(isPrivateIp("1.1.1.1")).toBe(false);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("93.184.216.34")).toBe(false);
    expect(isPrivateIp("2606:4700:4700::1111")).toBe(false);
    expect(isPrivateIp("::ffff:8.8.8.8")).toBe(false);
  });

  it("uses uniform error message for failed DNS resolution, empty records, and private IPs", async () => {
    await expect(assertSafeUrl("http://127.0.0.1:8080")).rejects.toThrow(
      UNIFORM_SSRF_MESSAGE
    );
    await expect(assertSafeUrl("http://[::1]/")).rejects.toThrow(
      UNIFORM_SSRF_MESSAGE
    );

    vi.spyOn(dns.promises, "lookup").mockRejectedValueOnce(
      new Error("ENOTFOUND")
    );
    await expect(assertSafeUrl("https://missing.example.test/")).rejects.toThrow(
      UNIFORM_SSRF_MESSAGE
    );

    vi.spyOn(dns.promises, "lookup").mockResolvedValueOnce([] as never);
    await expect(assertSafeUrl("https://empty.example.test/")).rejects.toThrow(
      UNIFORM_SSRF_MESSAGE
    );

    vi.spyOn(dns.promises, "lookup").mockResolvedValueOnce([
      { address: "10.0.0.8", family: 4 },
    ] as never);
    await expect(assertSafeUrl("https://rebind.example.test/")).rejects.toThrow(
      UNIFORM_SSRF_MESSAGE
    );
  });

  it("blocks DNS rebinding inside safeFetch custom lookup before socket connect", async () => {
    vi.spyOn(dns.promises, "lookup").mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
    ] as never);
    vi.spyOn(dns, "lookup").mockImplementation(((
      _hostname: string,
      _options: unknown,
      cb: unknown
    ) => {
      const callback = typeof _options === "function" ? _options : cb;
      (callback as (err: null, addrs: Array<{ address: string; family: number }>) => void)(
        null,
        [{ address: "127.0.0.1", family: 4 }]
      );
    }) as typeof dns.lookup);

    await expect(
      safeFetch("http://rebind-toctou.example.test/product")
    ).rejects.toThrow(SsrfBlockedError);
  });

  it("rejects unsafe protocols, localhost, and private IP URLs", async () => {
    await expect(assertSafeUrl("file:///etc/passwd")).rejects.toThrow(
      SsrfBlockedError
    );
    await expect(assertSafeUrl("ftp://example.com/file")).rejects.toThrow(
      SsrfBlockedError
    );
    await expect(assertSafeUrl("http://localhost:3000/api")).rejects.toThrow(
      SsrfBlockedError
    );
    await expect(assertSafeUrl("http://127.0.0.1:8080")).rejects.toThrow(
      SsrfBlockedError
    );
    await expect(assertSafeUrl("http://192.168.1.50")).rejects.toThrow(
      SsrfBlockedError
    );
    await expect(
      assertSafeUrl("http://169.254.169.254/latest/meta-data")
    ).rejects.toThrow(SsrfBlockedError);
    await expect(assertSafeUrl("http://db.internal/health")).rejects.toThrow(
      SsrfBlockedError
    );
  });

  it("accepts direct public IP HTTPS URLs", async () => {
    const u = await assertSafeUrl("https://1.1.1.1/product");
    expect(u.hostname).toBe("1.1.1.1");
  });
});

describe("Share-sheet URL extraction & store inference", () => {
  it("extracts URL from messy Android/Amazon share text", () => {
    const res = extractSharedPayload({
      url: "",
      text: "Check out Sony WH-1000XM5 Headphones! https://a.co/d/abc1234.",
      title: "",
    });
    expect(res.url).toBe("https://a.co/d/abc1234");
    expect(res.fallbackTitle).toBe("Check out Sony WH-1000XM5 Headphones!");
  });

  it("strips wrapping punctuation from URLs in prose", () => {
    const res = extractUrlFromText("Look at (https://example.com/item?id=5), nice!");
    expect(res.url).toBe("https://example.com/item?id=5");
  });

  it("extracts URL from title when url and text are empty", () => {
    const res = extractSharedPayload({
      title: "Cool Lamp https://www.ikea.com/us/en/p/lamp-123/",
    });
    expect(res.url).toBe("https://www.ikea.com/us/en/p/lamp-123/");
    expect(res.fallbackTitle).toBe("Cool Lamp");
  });

  it("extracts bare domain URLs without https:// and preserves remaining prose in url field", () => {
    const bare = extractSharedPayload({
      url: "amazon.com/dp/B09XS7JWHH",
    });
    expect(bare.url).toBe("https://amazon.com/dp/B09XS7JWHH");

    const shortBare = extractSharedPayload({
      text: "Check this out: a.co/d/abc1234",
    });
    expect(shortBare.url).toBe("https://a.co/d/abc1234");
    expect(shortBare.fallbackTitle).toBe("Check this out");

    const proseInUrl = extractSharedPayload({
      url: "Sony Headphones https://a.co/d/xyz789",
    });
    expect(proseInUrl.url).toBe("https://a.co/d/xyz789");
    expect(proseInUrl.fallbackTitle).toBe("Sony Headphones");

    expect(extractUrlFromText("ftp://example.com/file").url).toBeNull();
  });

  it("infers friendly store names and fallback titles", () => {
    expect(inferStoreName(new URL("https://a.co/d/123"))).toBe("Amazon");
    expect(inferStoreName(new URL("https://www.target.com/p/mug"))).toBe("Target");
    expect(inferStoreName(new URL("https://shop.coolgadgets.io/item"))).toBe(
      "Coolgadgets"
    );
    expect(
      inferTitleFromUrl(
        new URL("https://www.example.com/products/mechanical-keyboard-pro")
      )
    ).toBe("Mechanical Keyboard Pro");
    expect(
      inferTitleFromUrl(
        new URL("https://www.etsy.com/listing/1234567890/handmade-walnut-mug?ref=sr")
      )
    ).toBe("Handmade Walnut Mug");
    expect(
      inferStoreName(new URL("https://www.etsy.com/listing/1234567890/handmade-walnut-mug"))
    ).toBe("Etsy");
  });
});

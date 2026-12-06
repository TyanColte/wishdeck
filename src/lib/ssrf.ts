import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

export const UNIFORM_SSRF_MESSAGE =
  "URL target is not allowed or could not be reached";

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!normalized) return true;
  return (
    BLOCKED_HOSTNAMES.has(normalized) ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".localhost")
  );
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return 0;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inCidr4(ip: string, base: string, maskBits: number): boolean {
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

function isPrivateIpv4(ip: string): boolean {
  return (
    inCidr4(ip, "0.0.0.0", 8) || // "this" network
    inCidr4(ip, "10.0.0.0", 8) || // RFC1918
    inCidr4(ip, "100.64.0.0", 10) || // CGNAT
    inCidr4(ip, "127.0.0.0", 8) || // Loopback
    inCidr4(ip, "169.254.0.0", 16) || // Link-local / cloud metadata
    inCidr4(ip, "172.16.0.0", 12) || // RFC1918
    inCidr4(ip, "192.0.0.0", 24) || // IETF protocol assignments
    inCidr4(ip, "192.0.2.0", 24) || // TEST-NET-1
    inCidr4(ip, "192.168.0.0", 16) || // RFC1918
    inCidr4(ip, "198.18.0.0", 15) || // Benchmarking
    inCidr4(ip, "198.51.100.0", 24) || // TEST-NET-2
    inCidr4(ip, "203.0.113.0", 24) || // TEST-NET-3
    inCidr4(ip, "224.0.0.0", 4) || // Multicast
    inCidr4(ip, "240.0.0.0", 4) // Reserved / broadcast
  );
}

function parseIpv6SegmentGroup(tokens: string[], allowTrailingIpv4: boolean): number[] | null {
  const hextets: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) return null;
    if (tok.includes(".")) {
      if (!allowTrailingIpv4 || i !== tokens.length - 1 || net.isIP(tok) !== 4) {
        return null;
      }
      const octets = tok.split(".").map((part) => Number.parseInt(part, 10));
      hextets.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
    } else {
      if (!/^[0-9a-f]{1,4}$/i.test(tok)) {
        return null;
      }
      hextets.push(Number.parseInt(tok, 16));
    }
  }
  return hextets;
}

/**
 * Parses an IPv6 literal (including compressed "::", full hextets, and embedded IPv4 suffix)
 * into a 16-byte big-endian Uint8Array, or null if malformed.
 */
export function parseIpv6ToBytes(ip: string): Uint8Array | null {
  const clean = ip.trim().toLowerCase().split("%")[0].replace(/^\[|\]$/g, "");
  if (!clean || net.isIP(clean) !== 6) {
    return null;
  }

  const parts = clean.split("::");
  if (parts.length > 2) return null;

  const hasCompression = parts.length === 2;
  const leftTokens = parts[0] ? parts[0].split(":") : [];
  const rightTokens = hasCompression && parts[1] ? parts[1].split(":") : [];

  const leftHextets = parseIpv6SegmentGroup(leftTokens, !hasCompression);
  if (!leftHextets) return null;

  const rightHextets = hasCompression
    ? parseIpv6SegmentGroup(rightTokens, true)
    : [];
  if (!rightHextets) return null;

  const explicitCount = leftHextets.length + rightHextets.length;
  if (hasCompression ? explicitCount >= 8 : explicitCount !== 8) {
    return null;
  }

  const zeroFillCount = 8 - explicitCount;
  const bytes = new Uint8Array(16);
  let offset = 0;

  for (const h of leftHextets) {
    bytes[offset++] = (h >> 8) & 0xff;
    bytes[offset++] = h & 0xff;
  }
  offset += zeroFillCount * 2;
  for (const h of rightHextets) {
    bytes[offset++] = (h >> 8) & 0xff;
    bytes[offset++] = h & 0xff;
  }

  return bytes;
}

function inCidr6(
  ipBytes: Uint8Array,
  prefixBytes: Uint8Array,
  prefixBits: number
): boolean {
  const fullBytes = Math.floor(prefixBits / 8);
  for (let i = 0; i < fullBytes; i++) {
    if (ipBytes[i] !== prefixBytes[i]) return false;
  }
  const remBits = prefixBits % 8;
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((ipBytes[fullBytes] & mask) !== (prefixBytes[fullBytes] & mask)) {
      return false;
    }
  }
  return true;
}

function mustIpv6Bytes(cidrBase: string): Uint8Array {
  const parsed = parseIpv6ToBytes(cidrBase);
  if (!parsed) {
    throw new Error(`Invalid IPv6 CIDR base: ${cidrBase}`);
  }
  return parsed;
}

const IPV4_MAPPED_PREFIX = mustIpv6Bytes("::ffff:0:0");
const BLOCKED_IPV6_PREFIXES: Array<[Uint8Array, number]> = [
  [mustIpv6Bytes("::"), 128], // Unspecified ::/128
  [mustIpv6Bytes("::1"), 128], // Loopback ::1/128
  [mustIpv6Bytes("::"), 96], // IPv4-compatible ::/96
  [mustIpv6Bytes("64:ff9b::"), 96], // NAT64 well-known 64:ff9b::/96
  [mustIpv6Bytes("64:ff9b:1::"), 48], // NAT64 local-use 64:ff9b:1::/48
  [mustIpv6Bytes("100::"), 64], // Discard-only 100::/64
  [mustIpv6Bytes("2001::"), 32], // Teredo 2001::/32
  [mustIpv6Bytes("2001:10::"), 28], // ORCHID 2001:10::/28
  [mustIpv6Bytes("2001:20::"), 28], // ORCHIDv2 2001:20::/28
  [mustIpv6Bytes("2001:db8::"), 32], // Documentation 2001:db8::/32
  [mustIpv6Bytes("2002::"), 16], // 6to4 2002::/16
  [mustIpv6Bytes("fc00::"), 7], // Unique local fc00::/7
  [mustIpv6Bytes("fe80::"), 10], // Link-local fe80::/10
  [mustIpv6Bytes("fec0::"), 10], // Deprecated site-local fec0::/10
  [mustIpv6Bytes("ff00::"), 8], // Multicast ff00::/8
];

export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().split("%")[0].replace(/^\[|\]$/g, "");
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    const bytes = parseIpv6ToBytes(ip);
    if (!bytes) return true;

    // IPv4-mapped IPv6 addresses ::ffff:0:0/96 defer to IPv4 rules
    if (inCidr6(bytes, IPV4_MAPPED_PREFIX, 96)) {
      const mappedV4 = `${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`;
      return isPrivateIpv4(mappedV4);
    }

    for (const [prefix, bits] of BLOCKED_IPV6_PREFIXES) {
      if (inCidr6(bytes, prefix, bits)) {
        return true;
      }
    }
    return false;
  }
  return true;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export async function assertSafeHostnameOrIp(
  rawHostname: string
): Promise<Array<{ address: string; family: number }>> {
  const hostname = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname || isBlockedHostname(hostname)) {
    throw new SsrfBlockedError(UNIFORM_SSRF_MESSAGE);
  }

  const ipFamily = net.isIP(hostname);
  if (ipFamily !== 0) {
    if (isPrivateIp(hostname)) {
      throw new SsrfBlockedError(UNIFORM_SSRF_MESSAGE);
    }
    return [{ address: hostname, family: ipFamily }];
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.promises.lookup(hostname, { all: true });
  } catch {
    throw new SsrfBlockedError(UNIFORM_SSRF_MESSAGE);
  }

  if (!addresses.length) {
    throw new SsrfBlockedError(UNIFORM_SSRF_MESSAGE);
  }

  for (const entry of addresses) {
    if (isPrivateIp(entry.address)) {
      throw new SsrfBlockedError(UNIFORM_SSRF_MESSAGE);
    }
  }

  return addresses;
}

export async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError("Invalid URL format");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError("Only HTTP and HTTPS URLs are allowed");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SsrfBlockedError("URL is missing a hostname");
  }

  await assertSafeHostnameOrIp(hostname);
  return parsed;
}

export interface SafeFetchOptions {
  maxRedirects?: number;
  maxBytes?: number;
  timeoutMs?: number;
  truncateOnMaxBytes?: boolean;
}

export interface SafeFetchResponse {
  ok: boolean;
  status: number;
  headers: Headers;
}

export interface SafeFetchResult {
  response: SafeFetchResponse;
  finalUrl: URL;
  buffer: Buffer;
}

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  const opts = typeof options === "object" && options !== null ? options : {};
  const wantsAll = opts.all === true;
  const cleanHost = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");

  if (isBlockedHostname(cleanHost)) {
    callback(new SsrfBlockedError(UNIFORM_SSRF_MESSAGE), wantsAll ? [] : "", 0);
    return;
  }

  const ipFamily = net.isIP(cleanHost);
  if (ipFamily !== 0) {
    if (isPrivateIp(cleanHost)) {
      callback(new SsrfBlockedError(UNIFORM_SSRF_MESSAGE), wantsAll ? [] : "", 0);
      return;
    }
    if (wantsAll) {
      callback(null, [{ address: cleanHost, family: ipFamily }]);
    } else {
      callback(null, cleanHost, ipFamily);
    }
    return;
  }

  dns.lookup(cleanHost, { all: true }, (err, addresses) => {
    if (err || !addresses || addresses.length === 0) {
      callback(new SsrfBlockedError(UNIFORM_SSRF_MESSAGE), wantsAll ? [] : "", 0);
      return;
    }

    for (const entry of addresses) {
      if (isPrivateIp(entry.address)) {
        callback(new SsrfBlockedError(UNIFORM_SSRF_MESSAGE), wantsAll ? [] : "", 0);
        return;
      }
    }

    const filtered =
      opts.family === 4 || opts.family === 6
        ? addresses.filter((entry) => entry.family === opts.family)
        : addresses;

    if (filtered.length === 0) {
      callback(new SsrfBlockedError(UNIFORM_SSRF_MESSAGE), wantsAll ? [] : "", 0);
      return;
    }

    if (wantsAll) {
      callback(null, filtered);
    } else {
      const chosen = filtered[0];
      callback(null, chosen.address, chosen.family);
    }
  });
};

function incomingHeadersToHeaders(rawHeaders: http.IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

function createDecompressStream(contentEncoding: string): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null {
  const normalized = contentEncoding.split(",")[0].trim().toLowerCase();
  if (normalized === "gzip" || normalized === "x-gzip") {
    return zlib.createGunzip();
  }
  if (normalized === "deflate") {
    return zlib.createInflate();
  }
  if (normalized === "br") {
    return zlib.createBrotliDecompress();
  }
  return null;
}

type HopOutcome =
  | { kind: "redirect"; location: string }
  | { kind: "final"; result: SafeFetchResult };

function performHopRequest(
  targetUrl: URL,
  method: string,
  headersRecord: Record<string, string>,
  body: string | Buffer | Uint8Array | null,
  remainingMs: number,
  maxBytes: number,
  truncateOnMaxBytes: boolean,
  signal?: AbortSignal | null
): Promise<HopOutcome> {
  return new Promise<HopOutcome>((resolve, reject) => {
    if (remainingMs <= 0) {
      reject(new Error("Request timed out"));
      return;
    }
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error("Request aborted"));
      return;
    }

    const client = targetUrl.protocol === "https:" ? https : http;
    let settled = false;
    let ended = false;
    let activeRes: http.IncomingMessage | null = null;
    let activeDecomp: zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null = null;

    const cleanup = () => {
      clearTimeout(timer);
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
      }
      if (activeRes && activeDecomp) {
        activeRes.unpipe(activeDecomp);
      }
      if (activeDecomp && !activeDecomp.destroyed) {
        activeDecomp.destroy();
      }
      if (activeRes && !activeRes.destroyed) {
        activeRes.destroy();
      }
      if (!req.destroyed) {
        req.destroy();
      }
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = client.request(
      targetUrl,
      {
        method,
        headers: headersRecord,
        lookup: safeLookup,
        agent: false,
      },
      (res) => {
        activeRes = res;
        const status = res.statusCode ?? 0;
        const responseHeaders = incomingHeadersToHeaders(res.headers);

        const location = responseHeaders.get("location");
        if (status >= 300 && status < 400 && location) {
          if (settled) return;
          settled = true;
          res.on("error", () => undefined);
          res.destroy();
          cleanup();
          resolve({ kind: "redirect", location });
          return;
        }

        const contentLength = responseHeaders.get("content-length");
        const contentLengthNum = contentLength ? Number(contentLength) : Number.NaN;
        if (
          !truncateOnMaxBytes &&
          contentLength &&
          Number.isFinite(contentLengthNum) &&
          contentLengthNum > maxBytes
        ) {
          res.on("error", () => undefined);
          fail(new Error(`Response exceeded max size of ${maxBytes} bytes`));
          return;
        }

        const safeResponse: SafeFetchResponse = {
          ok: status >= 200 && status < 300,
          status,
          headers: responseHeaders,
        };

        const encoding = responseHeaders.get("content-encoding") || "";
        const decomp = createDecompressStream(encoding);
        activeDecomp = decomp;

        res.on("error", (err) => {
          fail(err);
        });

        const outputStream: NodeJS.ReadableStream = decomp ? res.pipe(decomp) : res;
        if (decomp) {
          decomp.on("error", (err) => {
            fail(err);
          });
        }

        const chunks: Buffer[] = [];
        let total = 0;

        outputStream.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          if (total + buf.length > maxBytes) {
            if (truncateOnMaxBytes) {
              const remaining = maxBytes - total;
              if (remaining > 0) {
                chunks.push(buf.subarray(0, remaining));
              }
              settled = true;
              ended = true;
              cleanup();
              resolve({
                kind: "final",
                result: {
                  response: safeResponse,
                  finalUrl: targetUrl,
                  buffer: Buffer.concat(chunks),
                },
              });
              return;
            }
            fail(new Error(`Response stream exceeded max size of ${maxBytes} bytes`));
            return;
          }
          total += buf.length;
          chunks.push(buf);
        });

        outputStream.on("end", () => {
          if (settled) return;
          ended = true;
          settled = true;
          cleanup();
          resolve({
            kind: "final",
            result: {
              response: safeResponse,
              finalUrl: targetUrl,
              buffer: Buffer.concat(chunks),
            },
          });
        });

        outputStream.on("close", () => {
          if (!settled && !ended) {
            fail(new Error("Response stream closed prematurely"));
          }
        });
      }
    );

    const timer = setTimeout(() => {
      fail(new Error("Request timed out"));
    }, remainingMs);

    const onAbort = () => {
      fail(signal?.reason instanceof Error ? signal.reason : new Error("Request aborted"));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    req.on("error", (err) => {
      fail(err);
    });

    if (body !== null && method !== "GET" && method !== "HEAD") {
      req.write(body);
    }
    req.end();
  });
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? 5;
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
  const timeoutMs = options.timeoutMs ?? 8000;
  const truncateOnMaxBytes = options.truncateOnMaxBytes ?? false;
  const deadline = Date.now() + timeoutMs;

  let currentUrl = await assertSafeUrl(rawUrl);
  let method = (init.method || "GET").toUpperCase();

  const reqHeaders = new Headers(init.headers);
  if (!reqHeaders.has("accept-encoding")) {
    reqHeaders.set("accept-encoding", "gzip, deflate, br");
  }
  reqHeaders.delete("host");

  const headersRecord: Record<string, string> = {};
  reqHeaders.forEach((value, key) => {
    headersRecord[key] = value;
  });

  let body: string | Buffer | Uint8Array | null = null;
  if (
    typeof init.body === "string" ||
    Buffer.isBuffer(init.body) ||
    init.body instanceof Uint8Array
  ) {
    body = init.body;
  }

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error("Request timed out");
    }

    const outcome = await performHopRequest(
      currentUrl,
      method,
      headersRecord,
      body,
      remainingMs,
      maxBytes,
      truncateOnMaxBytes,
      init.signal
    );

    if (outcome.kind === "final") {
      return outcome.result;
    }

    if (hop === maxRedirects) {
      throw new Error("Too many redirects");
    }

    const nextUrl = new URL(outcome.location, currentUrl);
    currentUrl = await assertSafeUrl(nextUrl.toString());
    if (method !== "GET" && method !== "HEAD") {
      method = "GET";
      body = null;
    }
  }

  throw new Error("Too many redirects");
}

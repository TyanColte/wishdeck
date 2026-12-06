const URL_REGEX = /https?:\/\/[^\s<>"'`]+/gi;
const BARE_DOMAIN_REGEX =
  /(?:^|[\s(])((?:[a-z0-9-]+\.)+[a-z]{2,24}(?::\d{1,5})?(?:\/[^\s<>"'`]*)?)/gi;

const STORE_NAME_MAP: Array<[RegExp, string]> = [
  [/^(?:www\.|smile\.)?amazon\.[a-z.]+$/i, "Amazon"],
  [/^a\.co$/i, "Amazon"],
  [/^amzn\.(?:to|eu|asia)$/i, "Amazon"],
  [/^(?:www\.)?target\.com$/i, "Target"],
  [/^(?:www\.)?walmart\.com$/i, "Walmart"],
  [/^(?:www\.)?bestbuy\.com$/i, "Best Buy"],
  [/^(?:www\.)?etsy\.com$/i, "Etsy"],
  [/^(?:www\.)?ikea\.com$/i, "IKEA"],
  [/^(?:www\.)?homedepot\.com$/i, "The Home Depot"],
  [/^(?:www\.)?lowes\.com$/i, "Lowe's"],
  [/^(?:www\.)?lego\.com$/i, "LEGO"],
  [/^(?:www\.)?nintendo\.com$/i, "Nintendo"],
  [/^store\.steampowered\.com$/i, "Steam"],
  [/^(?:www\.)?sephora\.com$/i, "Sephora"],
  [/^(?:www\.)?ulta\.com$/i, "Ulta Beauty"],
  [/^(?:www\.)?nike\.com$/i, "Nike"],
  [/^(?:www\.)?adidas\.com$/i, "Adidas"],
  [/^(?:www\.)?rei\.com$/i, "REI"],
  [/^(?:www\.)?apple\.com$/i, "Apple"],
  [/^(?:www\.)?ebay\.com$/i, "eBay"],
  [/^(?:www\.)?newegg\.com$/i, "Newegg"],
  [/^(?:www\.)?bhphotovideo\.com$/i, "B&H Photo"],
  [/^(?:www\.)?microcenter\.com$/i, "Micro Center"],
  [/^(?:www\.)?bookshop\.org$/i, "Bookshop"],
  [/^(?:www\.)?barnesandnoble\.com$/i, "Barnes & Noble"],
  [/^(?:www\.)?costco\.com$/i, "Costco"],
  [/^(?:www\.)?chewy\.com$/i, "Chewy"],
  [/^(?:www\.)?wayfair\.com$/i, "Wayfair"],
  [/^(?:www\.)?williams-sonoma\.com$/i, "Williams Sonoma"],
  [/^(?:www\.)?crateandbarrel\.com$/i, "Crate & Barrel"],
  [/^(?:www\.)?nordstrom\.com$/i, "Nordstrom"],
  [/^(?:www\.)?uniqlo\.com$/i, "Uniqlo"],
  [/^(?:www\.)?aliexpress\.[a-z.]+$/i, "AliExpress"],
  [/^(?:www\.)?steampowered\.com$/i, "Steam"],
];

function cleanMatchedUrl(raw: string): string | null {
  // Strip trailing sentence punctuation that frequently trails URLs in shared text
  let cleaned = raw.trim().replace(/[.,);\]!?'"”’>]+$/g, "");
  // Balance trailing ) if URL itself contained (something)
  const openParens = (cleaned.match(/\(/g) || []).length;
  const closeParens = (cleaned.match(/\)/g) || []).length;
  if (closeParens > openParens) {
    cleaned = cleaned.replace(/\)+$/, "");
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractUrlFromText(input: string): {
  url: string | null;
  remainingText: string;
} {
  if (!input) return { url: null, remainingText: "" };
  const matches = input.match(URL_REGEX);
  if (matches) {
    for (const match of matches) {
      const valid = cleanMatchedUrl(match);
      if (valid) {
        const remainingText = input
          .replace(match, "")
          .replace(/\s+/g, " ")
          .replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "")
          .trim();
        return { url: valid, remainingText };
      }
    }
  }

  // Fallback for bare domain pastes without scheme (e.g., amazon.com/dp/..., a.co/d/...)
  // Do not coerce explicit non-http schemes like ftp:// or file://.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input.trim())) {
    BARE_DOMAIN_REGEX.lastIndex = 0;
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = BARE_DOMAIN_REGEX.exec(input)) !== null) {
      const rawDomainToken = bareMatch[1];
      const valid = cleanMatchedUrl(`https://${rawDomainToken}`);
      if (valid) {
        const remainingText = input
          .replace(rawDomainToken, "")
          .replace(/\s+/g, " ")
          .replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "")
          .trim();
        return { url: valid, remainingText };
      }
    }
  }

  return { url: null, remainingText: input.trim() };
}

export interface SharedPayloadInput {
  url?: string | null;
  text?: string | null;
  title?: string | null;
}

export interface ExtractedSharedPayload {
  url: string | null;
  fallbackTitle: string;
}

export function extractSharedPayload(
  input: SharedPayloadInput
): ExtractedSharedPayload {
  const rawUrl = (input.url || "").trim();
  const rawText = (input.text || "").trim();
  const rawTitle = (input.title || "").trim();

  let foundUrl: string | null = null;
  let cleanedUrlText = "";
  let cleanedText = rawText;
  let cleanedTitle = rawTitle;

  if (rawUrl) {
    const extracted = extractUrlFromText(rawUrl);
    foundUrl = extracted.url;
    cleanedUrlText = extracted.remainingText;
  }

  if (!foundUrl && rawText) {
    const extracted = extractUrlFromText(rawText);
    foundUrl = extracted.url;
    cleanedText = extracted.remainingText;
  }

  if (!foundUrl && rawTitle) {
    const extracted = extractUrlFromText(rawTitle);
    foundUrl = extracted.url;
    cleanedTitle = extracted.remainingText;
  }

  const fallbackTitle = cleanedTitle || cleanedText || cleanedUrlText || "";
  return { url: foundUrl, fallbackTitle };
}

export function inferStoreName(url: URL): string {
  const host = url.hostname.toLowerCase();
  for (const [pattern, name] of STORE_NAME_MAP) {
    if (pattern.test(host)) {
      return name;
    }
  }
  const bare = host.replace(/^(?:www|m|shop|store)\./i, "");
  const firstSegment = bare.split(".")[0] || bare;
  if (!firstSegment) return bare;
  return firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1);
}

export function inferTitleFromUrl(url: URL): string {
  const segments = url.pathname
    .split("/")
    .map((s) => decodeURIComponent(s))
    .filter(
      (s) =>
        s.length > 2 &&
        !/^\d+$/.test(s) &&
        !/^(dp|gp|product|products|p|ip|item|items|listing|listings|shop|en|us|ca|uk|s|d)$/i.test(
          s
        )
    );

  // Choose the most descriptive segment (longest containing letters & hyphens/spaces)
  let best = "";
  for (const seg of segments) {
    const cleaned = seg
      .replace(/\.(html?|php|aspx?)$/i, "")
      .replace(/[_-]+/g, " ")
      .trim();
    if (/[a-zA-Z]{3,}/.test(cleaned) && !/^[A-Z0-9]{8,}$/.test(cleaned)) {
      if (cleaned.length > best.length) {
        best = cleaned;
      }
    }
  }

  if (!best) {
    return inferStoreName(url) + " item";
  }

  return best
    .slice(0, 120)
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

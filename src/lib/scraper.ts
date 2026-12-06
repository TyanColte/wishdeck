import * as cheerio from "cheerio";
import { assertSafeUrl, safeFetch, SsrfBlockedError } from "@/lib/ssrf";
import type { ScrapedMetadata } from "@/lib/types";
import { inferStoreName, inferTitleFromUrl } from "@/lib/url-extract";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const CURRENCY_SYMBOLS: Record<string, string> = {
  $: "USD",
  "US$": "USD",
  "CA$": "CAD",
  "C$": "CAD",
  "A$": "AUD",
  "£": "GBP",
  "€": "EUR",
  "¥": "JPY",
};

const BOT_WALL_TITLES = [
  /^robot check$/i,
  /^just a moment\.{0,3}$/i,
  /^attention required/i,
  /^access denied$/i,
  /^sorry! something went wrong/i,
  /^security check$/i,
  /^are you a human/i,
  /^captcha$/i,
  /^verify you are human/i,
];

const IGNORED_IMAGE_PATTERNS = [
  /^data:/i,
  /\.svg(?:\?|$)/i,
  /1x1|pixel|spacer|blank|transparent/i,
  /sprite|favicon|spinner|loader|badge|icon[_-]/i,
  /amazon-adsystem|doubleclick|facebook\.com\/tr/i,
  /nav-sprite|prime-logo/i,
];

export interface ParsedPrice {
  priceText: string;
  priceCents: number | null;
  currency: string;
}

export function parsePrice(
  rawInput: string | number | null | undefined,
  fallbackCurrency = "USD"
): ParsedPrice {
  if (rawInput === null || rawInput === undefined) {
    return { priceText: "", priceCents: null, currency: fallbackCurrency };
  }

  if (typeof rawInput === "number") {
    if (!Number.isFinite(rawInput) || rawInput < 0) {
      return { priceText: "", priceCents: null, currency: fallbackCurrency };
    }
    const cents = Math.round(rawInput * 100);
    const symbol = fallbackCurrency === "GBP" ? "£" : fallbackCurrency === "EUR" ? "€" : "$";
    return {
      priceText: `${symbol}${(cents / 100).toFixed(2)}`,
      priceCents: cents,
      currency: fallbackCurrency,
    };
  }

  const trimmed = rawInput.replace(/\s+/g, " ").trim();
  if (!trimmed) {
    return { priceText: "", priceCents: null, currency: fallbackCurrency };
  }

  let currency = fallbackCurrency;
  const isoMatch = trimmed.match(/\b(USD|CAD|AUD|GBP|EUR|JPY)\b/i);
  if (isoMatch) {
    currency = isoMatch[1].toUpperCase();
  } else {
    for (const [sym, code] of Object.entries(CURRENCY_SYMBOLS)) {
      if (trimmed.includes(sym)) {
        currency = code;
        break;
      }
    }
  }

  const numMatch = trimmed.match(/(\d[\d,.\s]*\d|\d)/);
  if (!numMatch) {
    return { priceText: "", priceCents: null, currency };
  }

  let numericStr = numMatch[1].replace(/\s+/g, "");
  // Handle European comma decimal like "19,99" when no dot exists
  if (/^\d+,\d{2}$/.test(numericStr)) {
    numericStr = numericStr.replace(",", ".");
  } else {
    numericStr = numericStr.replace(/,/g, "");
  }

  const amount = Number.parseFloat(numericStr);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
    return { priceText: "", priceCents: null, currency };
  }

  const priceCents = Math.round(amount * 100);
  const symbol =
    currency === "GBP"
      ? "£"
      : currency === "EUR"
        ? "€"
        : currency === "JPY"
          ? "¥"
          : currency === "CAD"
            ? "CA$"
            : currency === "AUD"
              ? "A$"
              : "$";

  const formatted =
    currency === "JPY"
      ? `${symbol}${Math.round(amount)}`
      : `${symbol}${(priceCents / 100).toFixed(2)}`;

  return {
    priceText: formatted,
    priceCents,
    currency,
  };
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function stripStoreSuffix(title: string, storeName: string): string {
  let result = cleanText(title);
  if (!result) return "";
  // Common patterns: "Product Name : Amazon.com", "Product Name - Target", "Product Name | Etsy"
  const escapedStore = storeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  result = result
    .replace(new RegExp(`\\s*[:|\\-–—]\\s*${escapedStore}(?:\\.com)?\\s*$`, "i"), "")
    .replace(/\s*:\s*Amazon\.[a-z.]+\s*$/i, "")
    .replace(/^Amazon\.com\s*:\s*/i, "");
  return result.slice(0, 240).trim();
}

function resolveImageUrl(candidate: string, baseUrl: URL): string | null {
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  if (IGNORED_IMAGE_PATTERNS.some((p) => p.test(trimmed))) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function isProductType(typeVal: unknown): boolean {
  if (typeof typeVal === "string") {
    return /(?:^|:)Product$/i.test(typeVal);
  }
  if (Array.isArray(typeVal)) {
    return typeVal.some((v) => isProductType(v));
  }
  return false;
}

function collectJsonLdImages(img: unknown, out: string[]): void {
  if (!img) return;
  if (typeof img === "string") {
    out.push(img);
    return;
  }
  if (Array.isArray(img)) {
    for (const item of img) collectJsonLdImages(item, out);
    return;
  }
  if (typeof img === "object") {
    const obj = img as Record<string, unknown>;
    if (typeof obj.url === "string") out.push(obj.url);
    else if (typeof obj.contentUrl === "string") out.push(obj.contentUrl);
  }
}

function extractOfferPrice(offers: unknown): {
  price: string | number | null;
  currency?: string;
} {
  if (!offers) return { price: null };
  if (Array.isArray(offers)) {
    for (const o of offers) {
      const res = extractOfferPrice(o);
      if (res.price !== null) return res;
    }
    return { price: null };
  }
  if (typeof offers === "object") {
    const obj = offers as Record<string, unknown>;
    const currency =
      typeof obj.priceCurrency === "string" ? obj.priceCurrency : undefined;
    const candidate = obj.price ?? obj.lowPrice ?? obj.highPrice;
    if (typeof candidate === "string" || typeof candidate === "number") {
      return { price: candidate, currency };
    }
    if (obj.priceSpecification) {
      return extractOfferPrice(obj.priceSpecification);
    }
  }
  return { price: null };
}

function findProductsInJsonLd(
  node: unknown,
  found: Array<Record<string, unknown>>
): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) findProductsInJsonLd(item, found);
    return;
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if (isProductType(obj["@type"])) {
      found.push(obj);
    }
    if (obj["@graph"]) {
      findProductsInJsonLd(obj["@graph"], found);
    }
    if (obj.mainEntity) {
      findProductsInJsonLd(obj.mainEntity, found);
    }
  }
}

export function extractMetadataFromHtml(
  html: string,
  url: URL,
  fallbackTitle = ""
): ScrapedMetadata {
  const $ = cheerio.load(html);
  const storeName =
    cleanText(
      $('meta[property="og:site_name"]').attr("content") ||
        $('meta[name="application-name"]').attr("content") ||
        ""
    ) || inferStoreName(url);

  const rawCandidates: string[] = [];
  let title = "";
  let rawPrice: string | number | null = null;
  let currency = "USD";

  // Stage 1: JSON-LD Product schema
  const jsonLdProducts: Array<Record<string, unknown>> = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const rawJson = $(el).html();
    if (!rawJson) return;
    try {
      const parsed = JSON.parse(rawJson);
      findProductsInJsonLd(parsed, jsonLdProducts);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  if (jsonLdProducts.length > 0) {
    const product = jsonLdProducts[0];
    if (typeof product.name === "string" && product.name.trim()) {
      title = cleanText(product.name);
    }
    collectJsonLdImages(product.image, rawCandidates);
    const offer = extractOfferPrice(product.offers);
    if (offer.price !== null) {
      rawPrice = offer.price;
    }
    if (offer.currency) {
      currency = offer.currency.toUpperCase();
    }
  }

  // Stage 2: Open Graph & Twitter Card & standard meta
  const ogTitle =
    $('meta[property="og:title"]').attr("content") ||
    $('meta[name="twitter:title"]').attr("content") ||
    "";
  if (!title && ogTitle) {
    title = stripStoreSuffix(ogTitle, storeName);
  }

  const metaImages = [
    $('meta[property="og:image:secure_url"]').attr("content"),
    $('meta[property="og:image"]').attr("content"),
    $('meta[property="og:image:url"]').attr("content"),
    $('meta[name="twitter:image"]').attr("content"),
    $('meta[name="twitter:image:src"]').attr("content"),
  ];
  for (const img of metaImages) {
    if (img) rawCandidates.push(img);
  }

  if (rawPrice === null) {
    const metaPrice =
      $('meta[property="product:price:amount"]').attr("content") ||
      $('meta[property="og:price:amount"]').attr("content") ||
      $('meta[name="price"]').attr("content") ||
      "";
    if (metaPrice.trim()) {
      rawPrice = metaPrice.trim();
    }
  }
  const metaCurrency =
    $('meta[property="product:price:currency"]').attr("content") ||
    $('meta[property="og:price:currency"]').attr("content") ||
    "";
  if (metaCurrency.trim()) {
    currency = metaCurrency.trim().toUpperCase();
  }

  // Stage 3: Retailer-aware HTML & microdata fallbacks
  const isAmazonHost =
    /(?:^|\.)amazon\.[a-z.]+$/i.test(url.hostname) ||
    /^(?:a\.co|amzn\.[a-z]+)$/i.test(url.hostname);

  const amazonTitle =
    cleanText($("#productTitle").text()) ||
    cleanText($("#ebooksProductTitle").text()) ||
    (isAmazonHost ? cleanText($("#title").first().text()) : "");
  if (!title && amazonTitle) {
    title = amazonTitle;
  }

  const landingImg = $("#landingImage");
  if (landingImg.length) {
    const hiRes = landingImg.attr("data-old-hires");
    if (hiRes) rawCandidates.push(hiRes);
    const dynJson = landingImg.attr("data-a-dynamic-image");
    if (dynJson) {
      try {
        const parsedDyn = JSON.parse(dynJson) as Record<string, [number, number]>;
        const sortedUrls = Object.entries(parsedDyn)
          .sort((a, b) => (b[1]?.[0] || 0) - (a[1]?.[0] || 0))
          .map(([u]) => u);
        rawCandidates.push(...sortedUrls.slice(0, 3));
      } catch {
        // Ignore malformed dynamic image JSON
      }
    }
    const landingSrc = landingImg.attr("src");
    if (landingSrc) rawCandidates.push(landingSrc);
  }

  for (const sel of ["#imgBlkFront", "#ebooksImgBlkFront", "#main-image"]) {
    const el = $(sel).first();
    const hi = el.attr("data-old-hires");
    const src = el.attr("src");
    if (hi) rawCandidates.push(hi);
    if (src) rawCandidates.push(src);
  }

  if (isAmazonHost) {
    const hiResMatches = html.matchAll(
      /"hiRes"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/g
    );
    let count = 0;
    for (const m of hiResMatches) {
      if (m[1]) {
        rawCandidates.push(m[1]);
        count++;
        if (count >= 4) break;
      }
    }
    if (count === 0) {
      const largeMatches = html.matchAll(
        /"large"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/g
      );
      for (const m of largeMatches) {
        if (m[1]) {
          rawCandidates.push(m[1]);
          count++;
          if (count >= 4) break;
        }
      }
    }
  }

  if (rawPrice === null) {
    let amazonPrice =
      cleanText($("#corePrice_feature_div .a-price .a-offscreen").first().text()) ||
      cleanText(
        $("#corePriceDisplay_desktop_feature_div .a-price .a-offscreen")
          .first()
          .text()
      ) ||
      cleanText($("#apex_desktop .a-price .a-offscreen").first().text()) ||
      cleanText($("#priceblock_ourprice").first().text()) ||
      cleanText($("#priceblock_dealprice").first().text()) ||
      cleanText($("#price_inside_buybox").first().text()) ||
      cleanText($("#newBuyBoxPrice").first().text()) ||
      cleanText($(".a-price .a-offscreen").first().text());

    if (!amazonPrice) {
      const priceScope =
        $("#corePriceDisplay_desktop_feature_div .a-price").first().length > 0
          ? $("#corePriceDisplay_desktop_feature_div .a-price").first()
          : $("#corePrice_feature_div .a-price").first().length > 0
            ? $("#corePrice_feature_div .a-price").first()
            : $(".a-price").first();
      const whole = cleanText(priceScope.find(".a-price-whole").first().text()).replace(
        /[.,\s]+$/g,
        ""
      );
      const frac = cleanText(priceScope.find(".a-price-fraction").first().text());
      const sym = cleanText(priceScope.find(".a-price-symbol").first().text()) || "$";
      if (whole && /^\d[\d,]*$/.test(whole)) {
        amazonPrice = frac && /^\d{2}$/.test(frac) ? `${sym}${whole}.${frac}` : `${sym}${whole}`;
      }
    }

    if (!amazonPrice) {
      const twisterVal = $("#twister-plus-price-data-price").attr("value");
      if (twisterVal && /^\d+(?:\.\d{1,2})?$/.test(twisterVal.trim())) {
        amazonPrice = twisterVal.trim();
      }
    }

    if (!amazonPrice && isAmazonHost) {
      const scriptPrice = html.match(/"priceAmount"\s*:\s*([0-9]+(?:\.[0-9]{1,2})?)/);
      if (scriptPrice?.[1]) {
        amazonPrice = scriptPrice[1];
      }
    }

    if (amazonPrice) rawPrice = amazonPrice;
  }

  // Microdata
  if (!title) {
    const itemName =
      $('[itemprop="name"]').first().attr("content") ||
      cleanText($('[itemprop="name"]').first().text());
    if (itemName) title = itemName;
  }
  if (rawPrice === null) {
    const microPrice =
      $('[itemprop="price"]').first().attr("content") ||
      cleanText($('[itemprop="price"]').first().text());
    if (microPrice) rawPrice = microPrice;
  }
  const microImage =
    $('[itemprop="image"]').first().attr("content") ||
    $('[itemprop="image"]').first().attr("src");
  if (microImage) rawCandidates.push(microImage);

  // Generic H1 / <title> fallback
  const pageTitle = cleanText($("title").first().text());
  const isBotWall =
    BOT_WALL_TITLES.some((re) => re.test(pageTitle)) ||
    html.includes("/errors/validateCaptcha") ||
    html.includes("opfcaptcha.amazon.com");

  if (!title && !isBotWall) {
    const h1Text = cleanText($("h1").first().text());
    if (h1Text && h1Text.length >= 3 && h1Text.length <= 200) {
      title = h1Text;
    } else if (pageTitle) {
      title = stripStoreSuffix(pageTitle, storeName);
    }
  }

  // Additional candidate <img> elements if needed
  if (rawCandidates.length < 4 && !isBotWall) {
    $("img").each((_, el) => {
      if (rawCandidates.length >= 12) return;
      const src =
        $(el).attr("src") ||
        $(el).attr("data-src") ||
        $(el).attr("data-lazy-src");
      if (!src) return;
      const widthAttr = Number($(el).attr("width") || 0);
      const heightAttr = Number($(el).attr("height") || 0);
      if ((widthAttr > 0 && widthAttr < 80) || (heightAttr > 0 && heightAttr < 80)) {
        return;
      }
      rawCandidates.push(src);
    });
  }

  const dedupedImages: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawCandidates) {
    const resolved = resolveImageUrl(raw, url);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      dedupedImages.push(resolved);
      if (dedupedImages.length >= 6) break;
    }
  }

  const parsedPrice = parsePrice(rawPrice, currency);
  const finalTitle =
    title || cleanText(fallbackTitle) || inferTitleFromUrl(url);
  const partial =
    isBotWall || (!title && dedupedImages.length === 0 && parsedPrice.priceCents === null);

  return {
    url: url.toString(),
    title: finalTitle.slice(0, 240),
    imageUrl: dedupedImages[0] || "",
    imageCandidates: dedupedImages,
    priceText: parsedPrice.priceText,
    priceCents: parsedPrice.priceCents,
    currency: parsedPrice.currency,
    storeName: storeName.slice(0, 80),
    partial,
  };
}

export async function scrapeUrl(
  rawUrl: string,
  fallbackTitle = ""
): Promise<ScrapedMetadata> {
  const safeUrl = await assertSafeUrl(rawUrl);
  const storeName = inferStoreName(safeUrl);
  const fallback: ScrapedMetadata = {
    url: safeUrl.toString(),
    title: cleanText(fallbackTitle) || inferTitleFromUrl(safeUrl),
    imageUrl: "",
    imageCandidates: [],
    priceText: "",
    priceCents: null,
    currency: "USD",
    storeName,
    partial: true,
  };

  try {
    const { response, finalUrl, buffer } = await safeFetch(
      safeUrl.toString(),
      {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          "Upgrade-Insecure-Requests": "1",
          "Sec-Fetch-Dest": "document",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Site": "none",
          "Cache-Control": "no-cache",
        },
      },
      {
        maxRedirects: 8,
        maxBytes: 6 * 1024 * 1024,
        truncateOnMaxBytes: true,
        timeoutMs: 12000,
      }
    );

    if (!response.ok) {
      return {
        ...fallback,
        url: finalUrl.toString(),
        storeName: inferStoreName(finalUrl),
      };
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      return {
        ...fallback,
        url: finalUrl.toString(),
        storeName: inferStoreName(finalUrl),
      };
    }

    const html = buffer.toString("utf8");
    const extracted = extractMetadataFromHtml(html, finalUrl, fallbackTitle);
    return {
      ...extracted,
      url: finalUrl.toString(),
    };
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      throw err;
    }
    return fallback;
  }
}

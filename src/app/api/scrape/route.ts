import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { checkRateLimit, handleRouteError, jsonError } from "@/lib/http";
import { scrapeUrl } from "@/lib/scraper";
import { extractSharedPayload } from "@/lib/url-extract";

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    if (!user) return jsonError("Authentication required", 401);

    if (!checkRateLimit(`scrape:${user.id}`, 30, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const body = (await request.json()) as {
      url?: string;
      text?: string;
      title?: string;
    };

    const { url, fallbackTitle } = extractSharedPayload({
      url: body.url,
      text: body.text,
      title: body.title,
    });

    if (!url) {
      return jsonError("Please provide a valid http:// or https:// product link", 400);
    }

    const metadata = await scrapeUrl(url, fallbackTitle);
    return NextResponse.json(metadata);
  } catch (err) {
    return handleRouteError(err);
  }
}

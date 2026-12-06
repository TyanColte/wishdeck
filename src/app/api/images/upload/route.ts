import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { checkRateLimit, handleRouteError, jsonError } from "@/lib/http";
import {
  InvalidImageError,
  MAX_IMAGE_BYTES,
  saveImageBuffer,
} from "@/lib/images";

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    if (!user) return jsonError("Authentication required", 401);

    if (!checkRateLimit(`imgupload:${user.id}`, 30, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonError("Image file field 'file' is required", 400);
    }

    if (file.size === 0) {
      return jsonError("Image file is empty", 400);
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return jsonError("Image must be 5 MB or smaller", 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const imageUrl = saveImageBuffer(buffer, file.type);

    return NextResponse.json({ imageUrl }, { status: 201 });
  } catch (err) {
    if (err instanceof InvalidImageError) {
      return jsonError(err.message, 400);
    }
    return handleRouteError(err);
  }
}

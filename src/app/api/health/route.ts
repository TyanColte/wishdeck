import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    return NextResponse.json({ status: "ok", db: "ok" });
  } catch (err) {
    console.error("Health check failed:", err);
    return NextResponse.json(
      { status: "error", db: "unavailable" },
      { status: 500 }
    );
  }
}

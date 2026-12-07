import { fetchWireFeed } from "@/lib/data/wire";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const feed = await fetchWireFeed();
    return NextResponse.json(feed, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch {
    return NextResponse.json(
      {
        items: [],
        meta: {
          sourcesOk: 0,
          sourcesTotal: 0,
          updatedAt: new Date().toISOString(),
        },
      },
      { status: 503 },
    );
  }
}

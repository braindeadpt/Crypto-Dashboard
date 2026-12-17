import { getBoardContext } from "@/lib/frente/boardContext";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const board = await getBoardContext();
    const cacheable = board.context.marketUpdatedAt && board.context.sentimentUpdatedAt;
    return Response.json(board, {
      headers: {
        "Cache-Control": cacheable
          ? "public, max-age=0, s-maxage=15"
          : "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "board context unavailable" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

import { connection } from "next/server";
import { createRequestId } from "@/lib/server/logger";

export async function GET() {
  await connection();

  return Response.json(
    { status: "alive", requestId: createRequestId() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

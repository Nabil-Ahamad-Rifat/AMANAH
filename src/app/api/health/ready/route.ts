import { connection } from "next/server";
import { getAppDatabase } from "@/lib/server/db/database";
import { createRequestId, logError } from "@/lib/server/logger";

export async function GET() {
  await connection();

  const requestId = createRequestId();

  try {
    await (await getAppDatabase()).command({ ping: 1 });

    return Response.json(
      { status: "ready", dependencies: { mongodb: "ready" }, requestId },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    logError("readiness_check_failed", requestId, error);

    return Response.json(
      { status: "not_ready", requestId },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

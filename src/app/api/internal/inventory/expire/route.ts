import { isAuthorizedInventoryCronRequest } from "@/lib/inventory/cron-auth";
import { expirePendingReservations } from "@/lib/inventory/repository";
import { getServerEnvironment } from "@/lib/server/environment";
import { logSecurityEvent } from "@/lib/server/security-audit";
import { jsonResponse } from "@/lib/catalog/http";

export async function POST(request: Request) {
  const { INVENTORY_CRON_SECRET } = getServerEnvironment();
  if (
    !isAuthorizedInventoryCronRequest(
      request.headers.get("Authorization"),
      INVENTORY_CRON_SECRET,
    )
  ) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }
  const result = await expirePendingReservations();
  logSecurityEvent("inventory_expiry_run", { actorId: "inventory-worker" });
  return jsonResponse(
    {
      processed: result.processed,
      failedCount: result.failedIds.length,
    },
    result.failedIds.length > 0 ? 503 : 200,
  );
}

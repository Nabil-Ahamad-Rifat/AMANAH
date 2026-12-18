import { authorize } from "@/lib/auth/authorization";
import {
  inventoryErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import {
  idempotencyKeySchema,
  inventoryOperationSchema,
} from "@/lib/inventory/contracts";
import {
  adjustStock,
  disposeDamagedStock,
  receiveStock,
  setOpeningBalance,
  quarantineStock,
  recordDamagedReturn,
  recordSaleableReturn,
  transferStock,
} from "@/lib/inventory/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function POST(request: Request) {
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = inventoryOperationSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);

  const permission =
    parsed.data.type === "receive" ||
    parsed.data.type === "opening_balance" ||
    parsed.data.type === "saleable_return" ||
    parsed.data.type === "damaged_return"
      ? "inventory.receive"
      : "inventory.adjust";
  const authorization = await authorize(permission);
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const operationKey = idempotencyKeySchema.safeParse(
    request.headers.get("Idempotency-Key"),
  );
  if (!operationKey.success) {
    return jsonResponse({ error: "invalid_idempotency_key" }, 400);
  }

  const type = parsed.data.type;
  try {
    let balance;
    switch (parsed.data.type) {
      case "receive":
        balance = await receiveStock(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "opening_balance":
        balance = await setOpeningBalance(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "adjustment":
        balance = await adjustStock(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantityDelta: parsed.data.quantityDelta,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "quarantine":
        balance = await quarantineStock(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "disposal":
        balance = await disposeDamagedStock(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "saleable_return":
        balance = await recordSaleableReturn(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "damaged_return":
        balance = await recordDamagedReturn(
          {
            variantId: parsed.data.variantId,
            locationCode: parsed.data.locationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
      case "transfer":
        balance = await transferStock(
          {
            variantId: parsed.data.variantId,
            sourceLocationCode: parsed.data.sourceLocationCode,
            destinationLocationCode: parsed.data.destinationLocationCode,
            quantity: parsed.data.quantity,
            reason: parsed.data.reason,
          },
          operationKey.data,
          authorization.userId,
        );
        break;
    }
    const eventByType = {
      receive: "inventory_received",
      opening_balance: "inventory_opening_balance",
      adjustment: "inventory_adjusted",
      quarantine: "inventory_quarantined",
      disposal: "inventory_disposed",
      saleable_return: "inventory_returned",
      damaged_return: "inventory_returned",
      transfer: "inventory_transferred",
    } as const;
    logSecurityEvent(eventByType[type], {
      actorId: authorization.userId,
      targetId: parsed.data.variantId,
    });
    return jsonResponse({ result: balance });
  } catch (error) {
    const mapped = inventoryErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

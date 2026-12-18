import { createHash, createHmac, randomBytes } from "node:crypto";

export type FulfillmentState =
  | "pending_confirmation"
  | "confirmed"
  | "processing"
  | "assigned"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rejected"
  | "return_requested"
  | "return_approved"
  | "returned"
  | "refunded";

const transitions: Record<FulfillmentState, readonly FulfillmentState[]> = {
  pending_confirmation: ["confirmed", "cancelled", "rejected"],
  confirmed: ["processing", "cancelled"],
  processing: ["assigned", "cancelled"],
  assigned: ["in_transit", "cancelled"],
  in_transit: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: ["return_requested"],
  cancelled: [],
  rejected: [],
  return_requested: ["return_approved", "cancelled"],
  return_approved: ["returned", "cancelled"],
  returned: ["refunded"],
  refunded: [],
};

export function canTransitionOrder(
  from: FulfillmentState,
  to: FulfillmentState,
): boolean {
  return transitions[from].includes(to);
}

export function canonicalCheckoutFingerprint(
  value: Record<string, unknown>,
): string {
  const canonicalize = (nested: unknown): unknown => {
    if (Array.isArray(nested)) return nested.map(canonicalize);
    if (nested && typeof nested === "object") {
      return Object.keys(nested as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((result, key) => {
          result[key] = canonicalize((nested as Record<string, unknown>)[key]);
          return result;
        }, {});
    }
    return nested;
  };
  return JSON.stringify(canonicalize(value));
}

export function fingerprintCheckout(
  secret: string,
  value: Record<string, unknown>,
): string {
  return createHmac("sha256", secret)
    .update(canonicalCheckoutFingerprint(value))
    .digest("hex");
}

export function normalizePhoneLookup(value: string): string {
  return value.startsWith("+880") ? value : `+880${value.slice(1)}`;
}

export function hashLookupSecret(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function sha256TrackingToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createPublicOrderReference(): string {
  return randomBytes(24).toString("base64url").toLowerCase();
}

export function createTrackingToken(): string {
  return randomBytes(32).toString("base64url");
}

import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { ObjectId } from "mongodb";
import { getAppDatabase } from "@/lib/server/db/database";
import { sha256TrackingToken } from "@/lib/orders/policy";

export type PublicTrackingDto = {
  publicReference: string;
  fulfillmentState: string;
  paymentState: string;
  delivery: {
    districtCode: string;
    areaCode: string;
  };
  maskedName: string | null;
  milestones: { state: string; at: string } | null;
};

export function createTrackingSessionCookie(input: {
  publicReference: string;
  orderId: string;
  secret: string;
  ttlSeconds?: number;
}): string {
  const expiresAt = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? 900);
  const payload = `${input.publicReference}.${input.orderId}.${expiresAt}`;
  const signature = createHmac("sha256", input.secret)
    .update(payload)
    .digest("base64url");
  return Buffer.from(`${payload}.${signature}`).toString("base64url");
}

export function verifyTrackingSessionCookie(
  cookie: string,
  secret: string,
): { publicReference: string; orderId: string } | null {
  try {
    const decoded = Buffer.from(cookie, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 4) return null;
    const [publicReference, orderId, expiresText, signature] = parts;
    const expiresAt = Number(expiresText);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() / 1000)
      return null;
    const expected = createHmac("sha256", secret)
      .update(`${publicReference}.${orderId}.${expiresText}`)
      .digest("base64url");
    const supplied = Buffer.from(signature);
    const wanted = Buffer.from(expected);
    if (supplied.length !== wanted.length || !timingSafeEqual(supplied, wanted))
      return null;
    if (!ObjectId.isValid(orderId)) return null;
    return { publicReference, orderId };
  } catch {
    return null;
  }
}

export function trackingCookieHeader(value: string): string {
  return `amanah_tracking=${value}; Path=/api/tracking; HttpOnly; SameSite=Strict; Secure; Max-Age=900`;
}

function maskName(name: string): string | null {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return null;
  return parts
    .map(
      (part) =>
        `${part.slice(0, 1)}${"*".repeat(Math.min(4, Math.max(1, part.length - 1)))}`,
    )
    .join(" ");
}

export async function exchangeTrackingToken(input: {
  publicReference: string;
  trackingToken: string;
}): Promise<{ orderId: string } | null> {
  if (
    input.publicReference.length < 16 ||
    input.publicReference.length > 64 ||
    input.trackingToken.length < 32 ||
    input.trackingToken.length > 128
  )
    return null;
  const db = await getAppDatabase();
  const order = await db
    .collection<{ _id: ObjectId; publicReference: string }>("orders")
    .findOne(
      { publicReference: input.publicReference },
      { projection: { _id: 1, publicReference: 1 } },
    );
  if (!order) return null;
  const tracking = await db
    .collection<{
      orderId: ObjectId;
      tokenHash: string;
      revoked: boolean;
      expiresAt: Date;
    }>("orderTracking")
    .findOne({
      orderId: order._id,
      tokenHash: sha256TrackingToken(input.trackingToken),
      revoked: false,
      expiresAt: { $gt: new Date() },
    });
  if (!tracking) return null;
  return { orderId: order._id.toHexString() };
}

export async function getPublicTracking(
  publicReference: string,
  orderId: string,
): Promise<PublicTrackingDto | null> {
  const db = await getAppDatabase();
  const objectId = new ObjectId(orderId);
  const order = await db
    .collection<{
      _id: ObjectId;
      publicReference: string;
      fulfillmentState: string;
      paymentState: string;
      delivery: { districtCode: string; areaCode: string };
      createdAt: Date;
      updatedAt: Date;
    }>("orders")
    .findOne(
      { _id: objectId, publicReference },
      {
        projection: {
          publicReference: 1,
          fulfillmentState: 1,
          paymentState: 1,
          delivery: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    );
  if (!order) return null;
  const contact = await db
    .collection<{ fullName: string }>("orderContacts")
    .findOne({ orderId: objectId }, { projection: { fullName: 1 } });
  return {
    publicReference: order.publicReference,
    fulfillmentState: order.fulfillmentState,
    paymentState: order.paymentState,
    delivery: {
      districtCode: order.delivery.districtCode,
      areaCode: order.delivery.areaCode,
    },
    maskedName: contact ? maskName(contact.fullName) : null,
    milestones:
      order.updatedAt > order.createdAt
        ? { state: order.fulfillmentState, at: order.updatedAt.toISOString() }
        : null,
  };
}

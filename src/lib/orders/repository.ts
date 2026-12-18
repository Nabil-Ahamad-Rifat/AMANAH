import "server-only";

import {
  MongoServerError,
  ObjectId,
  type ClientSession,
  type Db,
} from "mongodb";
import { getAppDatabase, getAppMongoClient } from "@/lib/server/db/database";
import { reserveStockInTransaction } from "@/lib/inventory/repository";
import { calculateCouponDiscount, calculateSubtotal } from "@/lib/cart/policy";
import type { CheckoutInput } from "@/lib/orders/contracts";
import {
  createPublicOrderReference,
  createTrackingToken,
  hashLookupSecret,
  sha256TrackingToken,
  type FulfillmentState,
  canTransitionOrder,
} from "@/lib/orders/policy";
import { transitionStockReservationInTransaction } from "@/lib/inventory/repository";

export class OrderError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "cart_empty"
      | "invalid_variant"
      | "insufficient_stock"
      | "coupon_invalid"
      | "coupon_limit"
      | "zone_unavailable"
      | "idempotency_conflict"
      | "invalid_transition"
      | "transaction_conflict"
      | "cart_conflict",
  ) {
    super(code);
  }
}

type CartDocument = {
  _id: ObjectId;
  cartKey: string;
  lines: { variantId: ObjectId; quantity: number }[];
  couponCode?: string;
  revision: number;
};

type CouponDocument = {
  _id: ObjectId;
  code: string;
  type: "fixed" | "percentage";
  amount: number;
  maximumDiscount?: number;
  minimumPurchase: number;
  startsAt: Date;
  endsAt: Date;
  productIds?: ObjectId[];
  categoryIds?: ObjectId[];
  variantIds?: ObjectId[];
  globalUsageLimit?: number;
  perScopeUsageLimit?: number;
  usedCount: number;
  status: "active" | "paused";
};

type DeliveryZoneDocument = {
  districtCode: string;
  areaCode: string;
  codEnabled: boolean;
  baseFee: number;
  weightFeePerKg: number;
  freeDeliveryThreshold?: number;
  status: "active" | "archived";
};

type IdempotencyDocument = {
  _id: ObjectId;
  scope: string;
  operation: "checkout";
  key: string;
  fingerprint: string;
  status: "completed";
  orderId: ObjectId;
  publicReference: string;
  expiresAt: Date;
  createdAt: Date;
};

let indexesPromise: Promise<void> | undefined;
async function ensureIndexes(db: Db): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      await Promise.all([
        db.collection("orders").createIndexes([
          {
            key: { publicReference: 1 },
            name: "orders_publicReference_unique",
            unique: true,
          },
          {
            key: { fulfillmentState: 1, createdAt: -1, _id: -1 },
            name: "orders_fulfillment_queue",
          },
        ]),
        db.collection("orderContacts").createIndexes([
          {
            key: { orderId: 1 },
            name: "order_contacts_order_unique",
            unique: true,
          },
          {
            key: { phoneLookupHmac: 1, createdAt: -1 },
            name: "order_contacts_phone_lookup",
          },
          {
            key: { emailLookupHmac: 1, createdAt: -1 },
            name: "order_contacts_email_lookup",
          },
        ]),
        db.collection("orderTracking").createIndexes([
          {
            key: { orderId: 1 },
            name: "order_tracking_order_unique",
            unique: true,
          },
          {
            key: { tokenHash: 1 },
            name: "order_tracking_token_unique",
            unique: true,
          },
        ]),
        db.collection<IdempotencyDocument>("idempotencyRecords").createIndexes([
          {
            key: { scope: 1, operation: 1, key: 1 },
            name: "idempotency_scope_operation_key_unique",
            unique: true,
          },
          {
            key: { expiresAt: 1 },
            name: "idempotency_expires_ttl",
            expireAfterSeconds: 0,
          },
        ]),
        db.collection("couponRedemptions").createIndexes([
          {
            key: { couponId: 1, scope: 1, key: 1 },
            name: "coupon_redemption_unique",
            unique: true,
          },
        ]),
        db.collection("outboxEvents").createIndexes([
          {
            key: { state: 1, createdAt: 1, _id: 1 },
            name: "outbox_state_created",
          },
          { key: { eventId: 1 }, name: "outbox_event_unique", unique: true },
        ]),
        db.collection("codEvents").createIndexes([
          {
            key: { orderId: 1, createdAt: 1 },
            name: "cod_events_order_time",
          },
        ]),
      ]);
    })().catch((error) => {
      indexesPromise = undefined;
      throw error;
    });
  }
  await indexesPromise;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

async function readCartAndTotals(
  db: Db,
  session: ClientSession,
  cartKey: string,
  input: CheckoutInput,
): Promise<{
  cart: CartDocument;
  lines: Record<string, unknown>[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  grandTotal: number;
  couponId: ObjectId | null;
  couponCode: string | null;
  zone: DeliveryZoneDocument;
  reservationLines: {
    variantId: string;
    locationCode: "MAIN";
    quantity: number;
  }[];
}> {
  const cart = await db
    .collection<CartDocument>("carts")
    .findOne({ cartKey }, { session });
  if (!cart || cart.lines.length === 0) throw new OrderError("cart_empty");
  if (cart.lines.length > 20) throw new OrderError("cart_conflict");

  const zone = await db
    .collection<DeliveryZoneDocument>("deliveryZones")
    .findOne(
      {
        districtCode: input.districtCode,
        areaCode: input.areaCode,
        status: "active",
      },
      { session },
    );
  if (!zone) throw new OrderError("zone_unavailable");
  if (!zone.codEnabled) throw new OrderError("zone_unavailable");

  const moneyLines: {
    variantId: string;
    quantity: number;
    unitPrice: number;
  }[] = [];
  const snapshots: Record<string, unknown>[] = [];
  const reservationLines: {
    variantId: string;
    locationCode: "MAIN";
    quantity: number;
  }[] = [];

  for (const line of cart.lines) {
    if (
      !Number.isSafeInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 1_000
    ) {
      throw new OrderError("cart_conflict");
    }
    const variant = await db
      .collection<{
        _id: ObjectId;
        productId: ObjectId;
        sku: string;
        attributes: Record<string, string | undefined>;
        priceOverride?: number;
        status: "active" | "archived";
      }>("productVariants")
      .findOne(
        { _id: line.variantId, status: "active" },
        {
          projection: {
            _id: 1,
            productId: 1,
            sku: 1,
            attributes: 1,
            priceOverride: 1,
            status: 1,
          },
          session,
        },
      );
    if (!variant) throw new OrderError("invalid_variant");
    const product = await db
      .collection<{
        _id: ObjectId;
        name: string;
        slug: string;
        categoryId: ObjectId;
        basePrice: number;
        salePrice?: number;
        status: "active" | "archived";
      }>("products")
      .findOne(
        { _id: variant.productId, status: "active" },
        {
          projection: {
            _id: 1,
            name: 1,
            slug: 1,
            categoryId: 1,
            basePrice: 1,
            salePrice: 1,
            status: 1,
          },
          session,
        },
      );
    if (!product) throw new OrderError("invalid_variant");
    const unitPrice =
      typeof variant.priceOverride === "number"
        ? variant.priceOverride
        : typeof product.salePrice === "number"
          ? product.salePrice
          : product.basePrice;
    moneyLines.push({
      variantId: line.variantId.toHexString(),
      quantity: line.quantity,
      unitPrice,
    });
    snapshots.push({
      productId: product._id.toHexString(),
      categoryId: product.categoryId.toHexString(),
      productName: product.name,
      productSlug: product.slug,
      variantId: variant._id.toHexString(),
      sku: variant.sku,
      attributes: variant.attributes,
      quantity: line.quantity,
      unitPrice,
      lineSubtotal: unitPrice * line.quantity,
    });
    reservationLines.push({
      variantId: line.variantId.toHexString(),
      locationCode: "MAIN",
      quantity: line.quantity,
    });
  }

  const subtotal = calculateSubtotal(moneyLines);
  let discount = 0;
  let couponId: ObjectId | null = null;
  let couponCode: string | null = null;
  if (cart.couponCode) {
    const now = new Date();
    const coupon = await db
      .collection<CouponDocument>("coupons")
      .findOne({ code: cart.couponCode, status: "active" }, { session });
    if (!coupon || now < coupon.startsAt || now > coupon.endsAt) {
      throw new OrderError("coupon_invalid");
    }
    if (subtotal < coupon.minimumPurchase)
      throw new OrderError("coupon_invalid");
    if (
      coupon.globalUsageLimit !== undefined &&
      coupon.usedCount >= coupon.globalUsageLimit
    )
      throw new OrderError("coupon_limit");
    let eligibleSubtotal = subtotal;
    if (coupon.variantIds || coupon.categoryIds || coupon.productIds) {
      eligibleSubtotal = 0;
      for (let index = 0; index < snapshots.length; index += 1) {
        const snapshot = snapshots[index] as Record<string, unknown>;
        const variantId = snapshot.variantId as string;
        const productId = snapshot.productId as string;
        const categoryId = snapshot.categoryId as string;
        const variantMatch =
          !coupon.variantIds ||
          coupon.variantIds.some((id) => id.toHexString() === variantId);
        const productMatch =
          !coupon.productIds ||
          coupon.productIds.some((id) => id.toHexString() === productId);
        const categoryMatch =
          !coupon.categoryIds ||
          coupon.categoryIds.some((id) => id.toHexString() === categoryId);
        const eligible = variantMatch && productMatch && categoryMatch;
        if (eligible) eligibleSubtotal += snapshot.lineSubtotal as number;
      }
    }
    discount = calculateCouponDiscount({
      subtotal,
      eligibleSubtotal,
      type: coupon.type,
      amount: coupon.amount,
      maximumDiscount: coupon.maximumDiscount,
    });
    couponId = coupon._id;
    couponCode = coupon.code;
  }

  const payableSubtotal = subtotal - discount;
  const deliveryFee =
    zone.freeDeliveryThreshold !== undefined &&
    payableSubtotal >= zone.freeDeliveryThreshold
      ? 0
      : zone.baseFee;

  return {
    cart,
    lines: snapshots,
    subtotal,
    discount,
    deliveryFee,
    grandTotal: payableSubtotal + deliveryFee,
    couponId,
    couponCode,
    zone,
    reservationLines,
  };
}

export async function createCheckoutOrder(input: {
  cartKey: string;
  idempotencyKey: string;
  fingerprint: string;
  checkout: CheckoutInput;
  lookupSecret: string;
  transactionDeadlineMs?: number;
}): Promise<{
  id: string;
  publicReference: string;
  trackingToken: string | null;
  status: "pending_confirmation";
  grandTotal: number;
  repeated: boolean;
}> {
  const client = await getAppMongoClient();
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const deadline = Date.now() + (input.transactionDeadlineMs ?? 5_000);
  while (Date.now() <= deadline) {
    const session = client.startSession();
    try {
      let result:
        | {
            id: string;
            publicReference: string;
            trackingToken: string;
            status: "pending_confirmation";
            grandTotal: number;
            repeated: boolean;
          }
        | undefined;
      await session.withTransaction(
        async () => {
          const dbWithSession = db;
          const totals = await readCartAndTotals(
            dbWithSession,
            session,
            input.cartKey,
            input.checkout,
          );
          const existing = await db
            .collection<IdempotencyDocument>("idempotencyRecords")
            .findOne(
              {
                scope: input.cartKey,
                operation: "checkout",
                key: input.idempotencyKey,
              },
              { session },
            );
          if (existing) {
            if (existing.fingerprint !== input.fingerprint) {
              throw new OrderError("idempotency_conflict");
            }
            throw new OrderError("cart_conflict");
          }

          const now = new Date();
          const publicReference = createPublicOrderReference();
          const trackingToken = createTrackingToken();
          const orderId = new ObjectId();
          const contactId = new ObjectId();
          const reservationOperationId = `checkout:${orderId.toHexString()}`;
          const reservation = await reserveStockInTransaction(
            db,
            session,
            {
              correlationId: orderId.toHexString(),
              lines: totals.reservationLines,
            },
            reservationOperationId,
          );

          if (totals.couponId) {
            const couponUpdate = await db
              .collection<CouponDocument>("coupons")
              .updateOne(
                {
                  _id: totals.couponId,
                  status: "active",
                  $expr: {
                    $or: [
                      { $eq: [{ $ifNull: ["$globalUsageLimit", null] }, null] },
                      { $lt: ["$usedCount", "$globalUsageLimit"] },
                    ],
                  },
                },
                { $inc: { usedCount: 1 } },
                { session },
              );
            if (couponUpdate.matchedCount === 0)
              throw new OrderError("coupon_limit");
            await db.collection("couponRedemptions").insertOne(
              {
                _id: new ObjectId(),
                couponId: totals.couponId,
                scope: input.cartKey,
                key: input.idempotencyKey,
                orderId,
                state: "redeemed",
                createdAt: now,
              },
              { session },
            );
          }

          await db.collection("orderContacts").insertOne(
            {
              _id: contactId,
              orderId,
              fullName: input.checkout.fullName,
              phone: input.checkout.phone,
              email: input.checkout.email,
              districtCode: input.checkout.districtCode,
              address: input.checkout.address,
              areaCode: input.checkout.areaCode,
              ...(input.checkout.note ? { note: input.checkout.note } : {}),
              phoneLookupHmac: hashLookupSecret(
                input.lookupSecret,
                input.checkout.phone,
              ),
              emailLookupHmac: hashLookupSecret(
                input.lookupSecret,
                input.checkout.email,
              ),
              retentionUntil: new Date(
                now.getTime() + 365 * 24 * 60 * 60 * 1000,
              ),
              createdAt: now,
            },
            { session },
          );

          await db.collection("orders").insertOne(
            {
              _id: orderId,
              publicReference,
              contactId,
              lines: totals.lines,
              subtotal: totals.subtotal,
              discount: totals.discount,
              deliveryFee: totals.deliveryFee,
              total: totals.grandTotal,
              currency: "BDT",
              couponId: totals.couponId,
              couponCode: totals.couponCode,
              delivery: {
                districtCode: totals.zone.districtCode,
                areaCode: totals.zone.areaCode,
                codEnabled: true,
              },
              paymentMethod: "COD",
              paymentState: "pending",
              fulfillmentState: "pending_confirmation",
              riskState: "unchecked",
              reservationId: reservation.id,
              schemaVersion: 1,
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );

          await db.collection("orderTracking").insertOne(
            {
              _id: new ObjectId(),
              orderId,
              tokenHash: sha256TrackingToken(trackingToken),
              revoked: false,
              expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
              createdAt: now,
            },
            { session },
          );

          await db.collection("outboxEvents").insertOne(
            {
              _id: new ObjectId(),
              eventId: `order.created:${orderId.toHexString()}`,
              type: "order.created",
              state: "pending",
              payload: { orderId: orderId.toHexString(), publicReference },
              createdAt: now,
              attempts: 0,
            },
            { session },
          );

          await db
            .collection<IdempotencyDocument>("idempotencyRecords")
            .insertOne(
              {
                _id: new ObjectId(),
                scope: input.cartKey,
                operation: "checkout",
                key: input.idempotencyKey,
                fingerprint: input.fingerprint,
                status: "completed",
                orderId,
                publicReference,
                expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
                createdAt: now,
              },
              { session },
            );

          result = {
            id: orderId.toHexString(),
            publicReference,
            trackingToken,
            status: "pending_confirmation",
            grandTotal: totals.grandTotal,
            repeated: false,
          };
        },
        { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
      );
      if (!result) throw new OrderError("transaction_conflict");
      return result;
    } catch (error) {
      const existing = await db
        .collection<IdempotencyDocument>("idempotencyRecords")
        .findOne({
          scope: input.cartKey,
          operation: "checkout",
          key: input.idempotencyKey,
        });
      if (existing) {
        if (existing.fingerprint !== input.fingerprint) {
          throw new OrderError("idempotency_conflict");
        }
        const order = await db
          .collection<{
            total: number;
          }>("orders")
          .findOne({ _id: existing.orderId }, { projection: { total: 1 } });
        if (!order) throw new OrderError("transaction_conflict");
        return {
          id: existing.orderId.toHexString(),
          publicReference: existing.publicReference,
          trackingToken: null,
          status: "pending_confirmation" as const,
          grandTotal: order.total,
          repeated: true,
        };
      }
      if (isDuplicateKey(error) && Date.now() <= deadline) continue;
      throw error;
    } finally {
      await session.endSession();
    }
  }
  throw new OrderError("transaction_conflict");
}

export async function transitionOrder(input: {
  orderId: string;
  state: FulfillmentState;
  reason?: string;
  actorId: string;
}): Promise<{ id: string; fulfillmentState: FulfillmentState }> {
  const client = await getAppMongoClient();
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const session = client.startSession();
  try {
    let result: { id: string; fulfillmentState: FulfillmentState } | undefined;
    await session.withTransaction(
      async () => {
        const order = await db
          .collection<{
            _id: ObjectId;
            fulfillmentState: FulfillmentState;
            reservationId?: string;
            paymentState: "pending" | "collected" | "returned";
          }>("orders")
          .findOne({ _id: new ObjectId(input.orderId) }, { session });
        if (!order) throw new OrderError("not_found");
        if (!canTransitionOrder(order.fulfillmentState, input.state)) {
          throw new OrderError("invalid_transition");
        }
        const now = new Date();
        await db.collection("orders").updateOne(
          { _id: order._id, fulfillmentState: order.fulfillmentState },
          {
            $set: {
              fulfillmentState: input.state,
              updatedAt: now,
              ...(input.reason ? { rejectionReason: input.reason } : {}),
            },
          },
          { session },
        );

        if (input.state === "cancelled" || input.state === "rejected") {
          if (order.reservationId) {
            await transitionStockReservationInTransaction(
              db,
              session,
              order.reservationId,
              `order-transition:${order._id.toHexString()}:${input.state}`,
              "released",
            );
          }
        }
        if (input.state === "confirmed" && order.reservationId) {
          await transitionStockReservationInTransaction(
            db,
            session,
            order.reservationId,
            `order-transition:${order._id.toHexString()}:confirmed`,
            "committed",
          );
        }
        if (input.state === "delivered") {
          await db
            .collection("orders")
            .updateOne(
              { _id: order._id },
              { $set: { paymentState: "pending", deliveredAt: now } },
              { session },
            );
        }

        await db.collection("auditEvents").insertOne(
          {
            _id: new ObjectId(),
            event: "order_state_changed",
            actorId: input.actorId,
            orderId: order._id,
            fromState: order.fulfillmentState,
            toState: input.state,
            ...(input.reason ? { reason: input.reason } : {}),
            createdAt: now,
          },
          { session },
        );
        result = {
          id: order._id.toHexString(),
          fulfillmentState: input.state,
        };
      },
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
    );
    if (!result) throw new OrderError("transaction_conflict");
    return result;
  } finally {
    await session.endSession();
  }
}

export async function listOrders(input: {
  limit: number;
  cursor?: string;
}): Promise<{ items: unknown[]; nextCursor: string | null }> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const filter: Record<string, unknown> = input.cursor
    ? { _id: { $gt: new ObjectId(input.cursor) } }
    : {};
  const records = await db
    .collection("orders")
    .find(filter, {
      projection: {
        publicReference: 1,
        fulfillmentState: 1,
        paymentState: 1,
        total: 1,
        currency: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    })
    .sort({ _id: 1 })
    .limit(input.limit + 1)
    .toArray();
  const hasMore = records.length > input.limit;
  const visible = hasMore ? records.slice(0, input.limit) : records;
  return {
    items: visible.map((record) => ({
      id: record._id.toHexString(),
      publicReference: record.publicReference,
      fulfillmentState: record.fulfillmentState,
      paymentState: record.paymentState,
      total: record.total,
      currency: record.currency,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    })),
    nextCursor:
      hasMore && visible.length
        ? visible[visible.length - 1]._id.toHexString()
        : null,
  };
}

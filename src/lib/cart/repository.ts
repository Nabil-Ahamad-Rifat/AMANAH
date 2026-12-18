import "server-only";

import { randomBytes } from "node:crypto";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { getAppDatabase } from "@/lib/server/db/database";
import { calculateCouponDiscount, calculateSubtotal } from "@/lib/cart/policy";
import { CART_TTL_MS, MAX_CART_LINES } from "@/lib/cart/contracts";

type CartLine = { variantId: ObjectId; quantity: number };
type CartDocument = {
  _id: ObjectId;
  cartKey: string;
  lines: CartLine[];
  couponCode?: string;
  revision: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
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
  _id: ObjectId;
  districtCode: string;
  areaCode: string;
  codEnabled: boolean;
  baseFee: number;
  weightFeePerKg: number;
  freeDeliveryThreshold?: number;
  status: "active" | "archived";
};

export class CartError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "line_limit"
      | "invalid_variant"
      | "coupon_invalid"
      | "zone_unavailable"
      | "coupon_limit"
      | "delivery_unavailable"
      | "cart_conflict",
  ) {
    super(code);
  }
}

let indexesPromise: Promise<void> | undefined;
async function ensureIndexes(db: Db): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      await db.collection<CartDocument>("carts").createIndexes([
        { key: { cartKey: 1 }, name: "carts_cartKey_unique", unique: true },
        {
          key: { expiresAt: 1 },
          name: "carts_expiresAt_ttl",
          expireAfterSeconds: 0,
        },
      ]);
      await db.collection<CouponDocument>("coupons").createIndexes([
        { key: { code: 1 }, name: "coupons_code_unique", unique: true },
        { key: { status: 1, endsAt: 1 }, name: "coupons_status_ends" },
      ]);
      await db.collection<DeliveryZoneDocument>("deliveryZones").createIndexes([
        {
          key: { districtCode: 1, areaCode: 1 },
          name: "delivery_zones_unique",
          unique: true,
        },
        {
          key: { status: 1, districtCode: 1, areaCode: 1 },
          name: "delivery_zones_lookup",
        },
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

export function createCartKey(): string {
  return randomBytes(32).toString("base64url");
}

export async function getOrCreateCart(
  cartKey?: string,
): Promise<{ cartKey: string; cart: CartDocument }> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const now = new Date();
  if (cartKey) {
    const existing = await db.collection<CartDocument>("carts").findOne({
      cartKey,
      expiresAt: { $gt: now },
    });
    if (existing) return { cartKey, cart: existing };
  }
  const key = createCartKey();
  const cart: CartDocument = {
    _id: new ObjectId(),
    cartKey: key,
    lines: [],
    revision: 1,
    expiresAt: new Date(now.getTime() + CART_TTL_MS),
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<CartDocument>("carts").insertOne(cart);
  return { cartKey: key, cart };
}

async function requireActiveVariant(
  db: Db,
  variantId: ObjectId,
): Promise<{
  variantId: ObjectId;
  productId: ObjectId;
  categoryId: ObjectId;
  name: string;
  sku: string;
  attributes: Record<string, string | undefined>;
  unitPrice: number;
  status: "active";
}> {
  type VariantLookup = {
    _id: ObjectId;
    productId: ObjectId;
    sku: string;
    attributes?: Record<string, string | undefined>;
    priceOverride?: number;
  };
  type ProductLookup = {
    name: string;
    categoryId: ObjectId;
    basePrice: number;
    salePrice?: number;
  };
  const variant = await db.collection<VariantLookup>("productVariants").findOne(
    { _id: variantId, status: "active" },
    {
      projection: {
        _id: 1,
        productId: 1,
        sku: 1,
        attributes: 1,
        priceOverride: 1,
      },
    },
  );
  if (!variant) throw new CartError("invalid_variant");
  const product = await db
    .collection<ProductLookup>("products")
    .findOne(
      { _id: variant.productId, status: "active" },
      { projection: { name: 1, categoryId: 1, basePrice: 1, salePrice: 1 } },
    );
  if (!product) throw new CartError("invalid_variant");
  const unitPrice =
    typeof variant.priceOverride === "number"
      ? variant.priceOverride
      : typeof product.salePrice === "number"
        ? product.salePrice
        : (product.basePrice as number);
  return {
    variantId,
    productId: variant.productId as ObjectId,
    categoryId: product.categoryId as ObjectId,
    name: product.name as string,
    sku: variant.sku as string,
    attributes:
      (variant.attributes as Record<string, string | undefined>) ?? {},
    unitPrice,
    status: "active",
  };
}

export async function getCartSnapshot(cartKey: string): Promise<unknown> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const { cart } = await getOrCreateCart(cartKey);
  const variants = await Promise.all(
    cart.lines.map(async (line) => {
      try {
        return {
          line,
          variant: await requireActiveVariant(db, line.variantId),
        };
      } catch (error) {
        if (error instanceof CartError && error.code === "invalid_variant")
          return { line, variant: null };
        throw error;
      }
    }),
  );
  const availableLines = variants.filter(
    (
      item,
    ): item is typeof item & { variant: NonNullable<typeof item.variant> } =>
      item.variant !== null,
  );
  const subtotal = calculateSubtotal(
    availableLines.map(({ line, variant }) => ({
      variantId: line.variantId.toHexString(),
      quantity: line.quantity,
      unitPrice: variant.unitPrice,
    })),
  );
  let discount = 0;
  if (cart.couponCode) {
    const coupon = await db
      .collection<CouponDocument>("coupons")
      .findOne({ code: cart.couponCode, status: "active" });
    if (
      coupon &&
      new Date() >= coupon.startsAt &&
      new Date() <= coupon.endsAt
    ) {
      const eligibleSubtotal = availableLines
        .filter(
          ({ variant }) =>
            (!coupon.variantIds ||
              coupon.variantIds.some((id) => id.equals(variant.variantId))) &&
            (!coupon.categoryIds ||
              coupon.categoryIds.some((id) => id.equals(variant.categoryId))) &&
            (!coupon.productIds ||
              coupon.productIds.some((id) => id.equals(variant.productId))),
        )
        .reduce(
          (sum, { line, variant }) => sum + line.quantity * variant.unitPrice,
          0,
        );
      if (subtotal >= coupon.minimumPurchase) {
        discount = calculateCouponDiscount({
          subtotal,
          type: coupon.type,
          amount: coupon.amount,
          maximumDiscount: coupon.maximumDiscount,
          eligibleSubtotal,
        });
      }
    }
  }
  return {
    revision: cart.revision,
    couponCode: cart.couponCode ?? null,
    items: availableLines.map(({ line, variant }) => ({
      variantId: line.variantId.toHexString(),
      productId: variant.productId.toHexString(),
      name: variant.name,
      sku: variant.sku,
      attributes: variant.attributes,
      quantity: line.quantity,
      unitPrice: variant.unitPrice,
      lineSubtotal: line.quantity * variant.unitPrice,
    })),
    removedVariantIds: variants
      .filter(({ variant }) => variant === null)
      .map(({ line }) => line.variantId.toHexString()),
    totals: {
      subtotal,
      discount,
      deliveryFee: 0,
      grandTotal: subtotal - discount,
    },
  };
}

export async function mutateCart(
  cartKey: string | undefined,
  mutation: {
    type: "add" | "set" | "remove" | "clear";
    variantId?: string;
    quantity?: number;
  },
): Promise<unknown> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const result = await getOrCreateCart(cartKey);
  const cart = result.cart;
  if (mutation.type !== "clear" && mutation.variantId) {
    await requireActiveVariant(db, new ObjectId(mutation.variantId));
  }
  if (mutation.type === "clear") {
    cart.lines = [];
  } else if (mutation.type === "remove" && mutation.variantId) {
    const id = new ObjectId(mutation.variantId);
    cart.lines = cart.lines.filter((line) => !line.variantId.equals(id));
  } else if (mutation.variantId) {
    const id = new ObjectId(mutation.variantId);
    const quantity = mutation.quantity ?? 1;
    const existing = cart.lines.find((line) => line.variantId.equals(id));
    if (mutation.type === "set") {
      if (existing) existing.quantity = quantity;
      else {
        if (cart.lines.length >= MAX_CART_LINES)
          throw new CartError("line_limit");
        cart.lines.push({ variantId: id, quantity });
      }
    } else if (existing) {
      existing.quantity = Math.min(existing.quantity + quantity, 1_000);
    } else {
      if (cart.lines.length >= MAX_CART_LINES)
        throw new CartError("line_limit");
      cart.lines.push({ variantId: id, quantity });
    }
  }
  cart.revision += 1;
  cart.updatedAt = new Date();
  cart.expiresAt = new Date(cart.updatedAt.getTime() + CART_TTL_MS);
  const update = await db
    .collection<CartDocument>("carts")
    .replaceOne({ _id: cart._id, revision: cart.revision - 1 }, cart);
  if (update.matchedCount === 0) throw new CartError("cart_conflict");
  return getCartSnapshot(result.cartKey);
}

export async function attachCoupon(
  cartKey: string | undefined,
  code: string,
): Promise<unknown> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const result = await getOrCreateCart(cartKey);
  const coupon = await db
    .collection<CouponDocument>("coupons")
    .findOne({ code, status: "active" });
  if (!coupon || new Date() < coupon.startsAt || new Date() > coupon.endsAt)
    throw new CartError("coupon_invalid");
  if (
    coupon.globalUsageLimit !== undefined &&
    coupon.usedCount >= coupon.globalUsageLimit
  )
    throw new CartError("coupon_limit");
  await db.collection<CartDocument>("carts").updateOne(
    { _id: result.cart._id },
    {
      $set: {
        couponCode: code,
        revision: result.cart.revision + 1,
        updatedAt: new Date(),
      },
    },
  );
  return getCartSnapshot(result.cartKey);
}

export async function detachCoupon(
  cartKey: string | undefined,
): Promise<unknown> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const result = await getOrCreateCart(cartKey);
  await db.collection<CartDocument>("carts").updateOne(
    { _id: result.cart._id },
    {
      $unset: { couponCode: "" },
      $inc: { revision: 1 },
      $set: { updatedAt: new Date() },
    },
  );
  return getCartSnapshot(result.cartKey);
}

export async function createCoupon(
  input: Record<string, unknown>,
): Promise<{ id: string }> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const normalized = {
    ...input,
    startsAt: new Date(input.startsAt as string),
    endsAt: new Date(input.endsAt as string),
    ...(Array.isArray(input.productIds)
      ? {
          productIds: (input.productIds as string[]).map(
            (id) => new ObjectId(id),
          ),
        }
      : {}),
    ...(Array.isArray(input.categoryIds)
      ? {
          categoryIds: (input.categoryIds as string[]).map(
            (id) => new ObjectId(id),
          ),
        }
      : {}),
    ...(Array.isArray(input.variantIds)
      ? {
          variantIds: (input.variantIds as string[]).map(
            (id) => new ObjectId(id),
          ),
        }
      : {}),
  };
  try {
    const result = await db.collection<CouponDocument>("coupons").insertOne({
      _id: new ObjectId(),
      ...(normalized as Omit<CouponDocument, "_id" | "usedCount">),
      usedCount: 0,
    } as CouponDocument);
    return { id: result.insertedId.toHexString() };
  } catch (error) {
    if (isDuplicateKey(error)) throw new CartError("coupon_invalid");
    throw error;
  }
}

export async function createDeliveryZone(
  input: Record<string, unknown>,
): Promise<{ id: string }> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  try {
    const result = await db
      .collection<DeliveryZoneDocument>("deliveryZones")
      .insertOne({
        _id: new ObjectId(),
        ...(input as Omit<DeliveryZoneDocument, "_id" | "status">),
        status: "active",
      } as DeliveryZoneDocument);
    return { id: result.insertedId.toHexString() };
  } catch (error) {
    if (isDuplicateKey(error)) throw new CartError("zone_unavailable");
    throw error;
  }
}

export async function getDeliveryQuote(
  cartKey: string | undefined,
  districtCode: string,
  areaCode: string,
): Promise<unknown> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const snapshot = (await getCartSnapshot(
    (await getOrCreateCart(cartKey)).cartKey,
  )) as {
    items: Array<{ quantity: number; unitPrice: number }>;
    totals: { subtotal: number; discount: number };
  };
  const zone = await db
    .collection<DeliveryZoneDocument>("deliveryZones")
    .findOne({
      districtCode,
      areaCode,
      status: "active",
    });
  if (!zone) throw new CartError("zone_unavailable");
  if (!zone.codEnabled) throw new CartError("delivery_unavailable");
  const payableSubtotal = snapshot.totals.subtotal - snapshot.totals.discount;
  const deliveryFee =
    zone.freeDeliveryThreshold !== undefined &&
    payableSubtotal >= zone.freeDeliveryThreshold
      ? 0
      : zone.baseFee;
  return {
    districtCode,
    areaCode,
    codEnabled: true,
    deliveryFee,
    grandTotal: payableSubtotal + deliveryFee,
  };
}

export async function listCoupons(): Promise<unknown[]> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const coupons = await db
    .collection<CouponDocument>("coupons")
    .find(
      {},
      {
        projection: {
          code: 1,
          type: 1,
          amount: 1,
          maximumDiscount: 1,
          minimumPurchase: 1,
          startsAt: 1,
          endsAt: 1,
          globalUsageLimit: 1,
          perScopeUsageLimit: 1,
          usedCount: 1,
          status: 1,
        },
      },
    )
    .sort({ _id: -1 })
    .limit(100)
    .toArray();
  return coupons.map((coupon) => ({
    id: coupon._id.toHexString(),
    code: coupon.code,
    type: coupon.type,
    amount: coupon.amount,
    ...(coupon.maximumDiscount !== undefined
      ? { maximumDiscount: coupon.maximumDiscount }
      : {}),
    minimumPurchase: coupon.minimumPurchase,
    startsAt: coupon.startsAt.toISOString(),
    endsAt: coupon.endsAt.toISOString(),
    globalUsageLimit: coupon.globalUsageLimit ?? null,
    perScopeUsageLimit: coupon.perScopeUsageLimit ?? null,
    usedCount: coupon.usedCount,
    status: coupon.status,
  }));
}

export async function listDeliveryZones(): Promise<unknown[]> {
  const db = await getAppDatabase();
  await ensureIndexes(db);
  const zones = await db
    .collection<DeliveryZoneDocument>("deliveryZones")
    .find(
      { status: "active" },
      {
        projection: {
          districtCode: 1,
          areaCode: 1,
          codEnabled: 1,
          baseFee: 1,
          weightFeePerKg: 1,
          freeDeliveryThreshold: 1,
        },
      },
    )
    .sort({ districtCode: 1, areaCode: 1 })
    .limit(500)
    .toArray();
  return zones.map((zone) => ({
    districtCode: zone.districtCode,
    areaCode: zone.areaCode,
    codEnabled: zone.codEnabled,
    baseFee: zone.baseFee,
    weightFeePerKg: zone.weightFeePerKg,
    ...(zone.freeDeliveryThreshold !== undefined
      ? { freeDeliveryThreshold: zone.freeDeliveryThreshold }
      : {}),
  }));
}

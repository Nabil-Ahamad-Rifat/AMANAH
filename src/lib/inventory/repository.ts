import "server-only";

import { createHash } from "node:crypto";
import {
  MongoServerError,
  ObjectId,
  type ClientSession,
  type Db,
} from "mongodb";
import { getAppDatabase, getAppMongoClient } from "@/lib/server/db/database";
import {
  DEFAULT_INVENTORY_LOCATION,
  MAX_RECONCILIATION_MOVEMENTS,
  RESERVATION_TTL_MS,
  type InventoryAdjustmentInput,
  type InventoryLocationCreateInput,
  type InventoryMovementType,
  type InventoryQuantityOperationInput,
  type InventoryReceiveInput,
  type InventoryTransferInput,
  type StockReservationInput,
} from "@/lib/inventory/contracts";
import {
  applyBalanceDelta,
  getAvailableQuantity,
  InventoryInvariantError,
  type InventoryBalanceDelta,
  type InventoryBalanceState,
  type ReservationState,
} from "@/lib/inventory/policy";

type InventoryLocationDocument = {
  _id: string;
  code: string;
  name: string;
  status: "active" | "archived";
  activeWriteLeases?: number;
  createdAt: Date;
  updatedAt: Date;
};

type InventoryBalanceDocument = InventoryBalanceState & {
  _id: ObjectId;
  productId: ObjectId;
  variantId: ObjectId;
  locationCode: string;
  schemaVersion: 1;
  createdAt: Date;
  updatedAt: Date;
};

type InventoryMovementDocument = {
  _id: ObjectId;
  operationId: string;
  operationIndex: number;
  productId: ObjectId;
  variantId: ObjectId;
  locationCode: string;
  relatedLocationCode?: string;
  movementType: InventoryMovementType;
  deltas: InventoryBalanceDelta;
  before: InventoryBalanceState;
  after: InventoryBalanceState;
  reason: string;
  actorId: string;
  correlationId: string;
  reservationId?: ObjectId;
  createdAt: Date;
};

type InventoryOperationDocument<TResult = unknown> = {
  _id: string;
  fingerprint: string;
  kind: string;
  actorId: string;
  result: TResult;
  createdAt: Date;
};

type StockReservationLine = {
  productId: ObjectId;
  variantId: ObjectId;
  locationCode: string;
  quantity: number;
};

type StockReservationDocument = {
  _id: ObjectId;
  operationId: string;
  correlationId: string;
  lines: StockReservationLine[];
  state: ReservationState;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type InventoryLocationDto = {
  code: string;
  name: string;
  status: InventoryLocationDocument["status"];
  createdAt: string;
  updatedAt: string;
};

export type InventoryBalanceDto = InventoryBalanceState & {
  productId: string;
  variantId: string;
  locationCode: string;
  available: number;
  updatedAt: string;
};

export type InventoryMovementDto = {
  id: string;
  productId: string;
  variantId: string;
  locationCode: string;
  relatedLocationCode?: string;
  movementType: InventoryMovementType;
  deltas: InventoryBalanceDelta;
  before: InventoryBalanceState;
  after: InventoryBalanceState;
  reason: string;
  actorId: string;
  correlationId: string;
  reservationId?: string;
  createdAt: string;
};

export type StockReservationDto = {
  id: string;
  correlationId: string;
  state: ReservationState;
  lines: {
    productId: string;
    variantId: string;
    locationCode: string;
    quantity: number;
  }[];
  expiresAt: string;
};

export class InventoryError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "location_unavailable"
      | "duplicate_location"
      | "insufficient_stock"
      | "inventory_conflict"
      | "idempotency_conflict"
      | "invalid_balance"
      | "opening_balance_exists"
      | "reservation_conflict",
  ) {
    super(code);
    this.name = "InventoryError";
  }
}

let indexesPromise: Promise<void> | undefined;

export async function ensureInventoryIndexes(db?: Db): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      const database = db ?? (await getAppDatabase());
      await Promise.all([
        database
          .collection<InventoryLocationDocument>("inventoryLocations")
          .createIndexes([
            {
              key: { code: 1 },
              name: "inventory_locations_code_unique",
              unique: true,
            },
            {
              key: { status: 1, code: 1 },
              name: "inventory_locations_status_code",
            },
          ]),
        database
          .collection<InventoryBalanceDocument>("inventoryBalances")
          .createIndexes([
            {
              key: { variantId: 1, locationCode: 1 },
              name: "inventory_balances_variant_location_unique",
              unique: true,
            },
            {
              key: { locationCode: 1, _id: 1 },
              name: "inventory_balances_location_id",
            },
            {
              key: { productId: 1, _id: 1 },
              name: "inventory_balances_product_id",
            },
          ]),
        database
          .collection<InventoryMovementDocument>("inventoryMovements")
          .createIndexes([
            {
              key: { operationId: 1, operationIndex: 1 },
              name: "inventory_movements_operation_entry_unique",
              unique: true,
            },
            {
              key: { variantId: 1, locationCode: 1, createdAt: -1, _id: -1 },
              name: "inventory_movements_variant_location_time",
            },
            {
              key: { locationCode: 1, createdAt: -1, _id: -1 },
              name: "inventory_movements_location_time",
            },
          ]),
        database
          .collection<InventoryOperationDocument>("inventoryOperations")
          .createIndexes([
            {
              key: { actorId: 1, createdAt: -1 },
              name: "inventory_operations_actor_time",
            },
          ]),
        database
          .collection<StockReservationDocument>("stockReservations")
          .createIndexes([
            {
              key: { operationId: 1 },
              name: "stock_reservations_operation_unique",
              unique: true,
            },
            {
              key: { state: 1, expiresAt: 1, _id: 1 },
              name: "stock_reservations_expiry",
            },
          ]),
      ]);
    })().catch((error: unknown) => {
      indexesPromise = undefined;
      throw error;
    });
  }
  await indexesPromise;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

function toLocationDto(
  location: InventoryLocationDocument,
): InventoryLocationDto {
  return {
    code: location.code,
    name: location.name,
    status: location.status,
    createdAt: location.createdAt.toISOString(),
    updatedAt: location.updatedAt.toISOString(),
  };
}

function toBalanceDto(balance: InventoryBalanceDocument): InventoryBalanceDto {
  return {
    productId: balance.productId.toHexString(),
    variantId: balance.variantId.toHexString(),
    locationCode: balance.locationCode,
    onHand: balance.onHand,
    reserved: balance.reserved,
    damaged: balance.damaged,
    available: getAvailableQuantity(balance),
    updatedAt: balance.updatedAt.toISOString(),
  };
}

function toMovementDto(
  movement: InventoryMovementDocument,
): InventoryMovementDto {
  return {
    id: movement._id.toHexString(),
    productId: movement.productId.toHexString(),
    variantId: movement.variantId.toHexString(),
    locationCode: movement.locationCode,
    ...(movement.relatedLocationCode
      ? { relatedLocationCode: movement.relatedLocationCode }
      : {}),
    movementType: movement.movementType,
    deltas: movement.deltas,
    before: movement.before,
    after: movement.after,
    reason: movement.reason,
    actorId: movement.actorId,
    correlationId: movement.correlationId,
    ...(movement.reservationId
      ? { reservationId: movement.reservationId.toHexString() }
      : {}),
    createdAt: movement.createdAt.toISOString(),
  };
}

function toReservationDto(
  reservation: StockReservationDocument,
): StockReservationDto {
  return {
    id: reservation._id.toHexString(),
    correlationId: reservation.correlationId,
    state: reservation.state,
    lines: reservation.lines.map((line) => ({
      productId: line.productId.toHexString(),
      variantId: line.variantId.toHexString(),
      locationCode: line.locationCode,
      quantity: line.quantity,
    })),
    expiresAt: reservation.expiresAt.toISOString(),
  };
}

function stableFingerprint(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, normalize(nested)]),
      );
    }
    return input;
  };
  return createHash("sha256")
    .update(JSON.stringify(normalize(value)))
    .digest("hex");
}

async function runIdempotentTransaction<TResult>(
  kind: string,
  idempotencyKey: string,
  input: unknown,
  actorId: string,
  work: (
    db: Db,
    session: ClientSession,
    operationId: string,
    leaseLocation: (code: string) => Promise<InventoryLocationDocument>,
  ) => Promise<TResult>,
): Promise<TResult> {
  const [client, db] = await Promise.all([
    getAppMongoClient(),
    getAppDatabase(),
  ]);
  await ensureInventoryIndexes(db);
  const operationId = `${kind}:${actorId}:${idempotencyKey}`;
  const fingerprint = stableFingerprint(input);
  const operations = db.collection<InventoryOperationDocument<TResult>>(
    "inventoryOperations",
  );
  const session = client.startSession();
  try {
    try {
      const result = await session.withTransaction(
        async () => {
          const existing = await operations.findOne(
            { _id: operationId },
            { session },
          );
          if (existing) {
            if (existing.fingerprint !== fingerprint) {
              throw new InventoryError("idempotency_conflict");
            }
            return existing.result;
          }
          const leasedLocations = new Set<string>();
          const leaseLocation = async (
            code: string,
          ): Promise<InventoryLocationDocument> => {
            if (leasedLocations.has(code)) {
              const location = await db
                .collection<InventoryLocationDocument>("inventoryLocations")
                .findOne({ _id: code, status: "active" }, { session });
              if (!location) throw new InventoryError("location_unavailable");
              return location;
            }
            const leased = await db
              .collection<InventoryLocationDocument>("inventoryLocations")
              .findOneAndUpdate(
                {
                  _id: code,
                  status: "active",
                  $or: [
                    { activeWriteLeases: { $exists: false } },
                    { activeWriteLeases: { $lt: 100_000 } },
                  ],
                },
                {
                  $inc: { activeWriteLeases: 1 },
                  $set: { updatedAt: new Date() },
                },
                { returnDocument: "after", session },
              );
            if (!leased) throw new InventoryError("location_unavailable");
            leasedLocations.add(code);
            return leased;
          };
          const value = await work(db, session, operationId, leaseLocation);
          for (const code of leasedLocations) {
            const released = await db
              .collection<InventoryLocationDocument>("inventoryLocations")
              .updateOne(
                { _id: code, activeWriteLeases: { $gt: 0 } },
                {
                  $inc: { activeWriteLeases: -1 },
                  $set: { updatedAt: new Date() },
                },
                { session },
              );
            if (released.matchedCount !== 1) {
              throw new Error("Inventory location lease could not be released");
            }
          }
          await operations.insertOne(
            {
              _id: operationId,
              fingerprint,
              kind,
              actorId,
              result: value,
              createdAt: new Date(),
            },
            { session },
          );
          return value;
        },
        {
          readPreference: "primary",
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" },
          maxCommitTimeMS: 5_000,
        },
      );
      if (result === undefined) {
        throw new Error("Inventory transaction returned no result");
      }
      return result;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const existing = await operations.findOne({ _id: operationId });
      if (!existing) throw error;
      if (existing.fingerprint !== fingerprint) {
        throw new InventoryError("idempotency_conflict");
      }
      return existing.result;
    }
  } finally {
    await session.endSession();
  }
}

async function requireInventoryVariant(
  db: Db,
  session: ClientSession,
  variantId: string,
  activeOnly = true,
): Promise<{ productId: ObjectId; variantId: ObjectId }> {
  const variant = await db
    .collection<{
      _id: ObjectId;
      productId: ObjectId;
      status: string;
    }>("productVariants")
    .findOne(
      {
        _id: new ObjectId(variantId),
        ...(activeOnly ? { status: "active" } : {}),
      },
      { projection: { _id: 1, productId: 1, status: 1 }, session },
    );
  if (!variant) throw new InventoryError("not_found");
  const product = await db
    .collection<{ _id: ObjectId; status: string }>("products")
    .findOne(
      { _id: variant.productId, ...(activeOnly ? { status: "active" } : {}) },
      { projection: { _id: 1 }, session },
    );
  if (!product) throw new InventoryError("not_found");
  return { productId: variant.productId, variantId: variant._id };
}

async function writeBalanceMovement(
  db: Db,
  session: ClientSession,
  input: {
    operationId: string;
    operationIndex: number;
    variantId: ObjectId;
    productId: ObjectId;
    locationCode: string;
    relatedLocationCode?: string;
    movementType: InventoryMovementType;
    deltas: InventoryBalanceDelta;
    reason: string;
    actorId: string;
    correlationId: string;
    reservationId?: ObjectId;
    allowCreate?: boolean;
  },
): Promise<InventoryBalanceDocument> {
  const balances = db.collection<InventoryBalanceDocument>("inventoryBalances");
  let current = await balances.findOne(
    {
      variantId: input.variantId,
      locationCode: input.locationCode,
    },
    { session },
  );
  const now = new Date();
  if (!current) {
    if (!input.allowCreate) throw new InventoryError("insufficient_stock");
    current = {
      _id: new ObjectId(),
      productId: input.productId,
      variantId: input.variantId,
      locationCode: input.locationCode,
      onHand: 0,
      reserved: 0,
      damaged: 0,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    await balances.insertOne(current, { session });
  }
  const before = {
    onHand: current.onHand,
    reserved: current.reserved,
    damaged: current.damaged,
  };
  let after: InventoryBalanceState;
  try {
    after = applyBalanceDelta(before, input.deltas);
  } catch (error) {
    if (error instanceof InventoryInvariantError) {
      throw new InventoryError("insufficient_stock");
    }
    throw error;
  }
  const updated = await balances.updateOne(
    {
      _id: current._id,
      onHand: current.onHand,
      reserved: current.reserved,
      damaged: current.damaged,
    },
    {
      $set: { ...after, updatedAt: now },
    },
    { session },
  );
  if (updated.matchedCount !== 1) {
    throw new InventoryError("inventory_conflict");
  }
  await db
    .collection<InventoryMovementDocument>("inventoryMovements")
    .insertOne(
      {
        _id: new ObjectId(),
        operationId: input.operationId,
        operationIndex: input.operationIndex,
        productId: input.productId,
        variantId: input.variantId,
        locationCode: input.locationCode,
        ...(input.relatedLocationCode
          ? { relatedLocationCode: input.relatedLocationCode }
          : {}),
        movementType: input.movementType,
        deltas: input.deltas,
        before,
        after,
        reason: input.reason,
        actorId: input.actorId,
        correlationId: input.correlationId,
        ...(input.reservationId ? { reservationId: input.reservationId } : {}),
        createdAt: now,
      },
      { session },
    );
  return { ...current, ...after, updatedAt: now };
}

export async function createInventoryLocation(
  input: InventoryLocationCreateInput,
): Promise<InventoryLocationDto> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const now = new Date();
  const location: InventoryLocationDocument = {
    _id: input.code,
    code: input.code,
    name: input.name,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db
      .collection<InventoryLocationDocument>("inventoryLocations")
      .insertOne(location);
  } catch (error) {
    if (isDuplicateKey(error)) throw new InventoryError("duplicate_location");
    throw error;
  }
  return toLocationDto(location);
}

export async function ensureDefaultInventoryLocation(): Promise<void> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const now = new Date();
  await db
    .collection<InventoryLocationDocument>("inventoryLocations")
    .updateOne(
      { _id: DEFAULT_INVENTORY_LOCATION.code },
      {
        $setOnInsert: {
          code: DEFAULT_INVENTORY_LOCATION.code,
          name: DEFAULT_INVENTORY_LOCATION.name,
          status: "active",
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
}

export async function listInventoryLocations(): Promise<
  InventoryLocationDto[]
> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const locations = await db
    .collection<InventoryLocationDocument>("inventoryLocations")
    .find(
      {},
      {
        projection: {
          _id: 1,
          code: 1,
          name: 1,
          status: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    )
    .sort({ code: 1 })
    .limit(100)
    .toArray();
  return locations.map(toLocationDto);
}

export async function setInventoryLocationStatus(
  code: string,
  status: "active" | "archived",
): Promise<InventoryLocationDto> {
  const [client, db] = await Promise.all([
    getAppMongoClient(),
    getAppDatabase(),
  ]);
  await ensureInventoryIndexes(db);
  const locations =
    db.collection<InventoryLocationDocument>("inventoryLocations");
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const location = await locations.findOne({ _id: code }, { session });
      if (!location) throw new InventoryError("not_found");
      if (status === "archived" && location.status !== "archived") {
        const [activeLocations, occupiedBalances, pendingReservations] =
          await Promise.all([
            locations.countDocuments(
              { status: "active", _id: { $ne: code } },
              { session },
            ),
            db
              .collection<InventoryBalanceDocument>("inventoryBalances")
              .countDocuments(
                {
                  locationCode: code,
                  $or: [
                    { onHand: { $gt: 0 } },
                    { reserved: { $gt: 0 } },
                    { damaged: { $gt: 0 } },
                  ],
                },
                { session },
              ),
            db
              .collection<StockReservationDocument>("stockReservations")
              .countDocuments(
                { state: "pending", "lines.locationCode": code },
                { session },
              ),
          ]);
        if (
          activeLocations === 0 ||
          occupiedBalances > 0 ||
          pendingReservations > 0
        ) {
          throw new InventoryError("location_unavailable");
        }
      }
      const updated = await locations.updateOne(
        {
          _id: code,
          status: location.status,
          ...(status === "archived"
            ? {
                $or: [
                  { activeWriteLeases: { $exists: false } },
                  { activeWriteLeases: 0 },
                ],
              }
            : {}),
        },
        { $set: { status, updatedAt: new Date() } },
        { session },
      );
      if (updated.matchedCount !== 1) {
        throw new InventoryError("inventory_conflict");
      }
      const result = await locations.findOne({ _id: code }, { session });
      if (!result) throw new InventoryError("not_found");
      return toLocationDto(result);
    });
  } finally {
    await session.endSession();
  }
}

async function applyStockOperation(
  kind: string,
  input:
    | InventoryReceiveInput
    | InventoryAdjustmentInput
    | InventoryQuantityOperationInput,
  operationKey: string,
  actorId: string,
  movementType: InventoryMovementType,
  deltas: (quantity: number) => InventoryBalanceDelta,
  activeOnly = false,
): Promise<InventoryBalanceDto> {
  return runIdempotentTransaction(
    kind,
    operationKey,
    input,
    actorId,
    async (db, session, operationId, leaseLocation) => {
      const location = await leaseLocation(input.locationCode);
      const productVariant = await requireInventoryVariant(
        db,
        session,
        input.variantId,
        activeOnly,
      );
      const state = await writeBalanceMovement(db, session, {
        operationId,
        operationIndex: 0,
        ...productVariant,
        locationCode: location.code,
        movementType,
        deltas: deltas(
          "quantity" in input ? input.quantity : Math.abs(input.quantityDelta),
        ),
        reason: input.reason,
        actorId,
        correlationId: operationId,
        allowCreate:
          movementType === "stock_received" ||
          movementType === "opening_balance",
      });
      return toBalanceDto(state);
    },
  );
}

export function receiveStock(
  input: InventoryReceiveInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return applyStockOperation(
    "receive",
    input,
    operationKey,
    actorId,
    "stock_received",
    (quantity) => ({ onHand: quantity, reserved: 0, damaged: 0 }),
    true,
  );
}

export function setOpeningBalance(
  input: InventoryReceiveInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return runIdempotentTransaction(
    "opening_balance",
    operationKey,
    input,
    actorId,
    async (db, session, operationId, leaseLocation) => {
      const location = await leaseLocation(input.locationCode);
      const productVariant = await requireInventoryVariant(
        db,
        session,
        input.variantId,
        true,
      );
      const existingMovement = await db
        .collection<InventoryMovementDocument>("inventoryMovements")
        .findOne(
          {
            variantId: productVariant.variantId,
            locationCode: location.code,
          },
          { projection: { _id: 1 }, session },
        );
      const existingBalance = await db
        .collection<InventoryBalanceDocument>("inventoryBalances")
        .findOne(
          {
            variantId: productVariant.variantId,
            locationCode: location.code,
          },
          { projection: { _id: 1 }, session },
        );
      if (existingMovement || existingBalance) {
        throw new InventoryError("opening_balance_exists");
      }
      const state = await writeBalanceMovement(db, session, {
        operationId,
        operationIndex: 0,
        ...productVariant,
        locationCode: location.code,
        movementType: "opening_balance",
        deltas: { onHand: input.quantity, reserved: 0, damaged: 0 },
        reason: input.reason,
        actorId,
        correlationId: operationId,
        allowCreate: true,
      });
      return toBalanceDto(state);
    },
  );
}

export function adjustStock(
  input: InventoryAdjustmentInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return runIdempotentTransaction(
    "adjustment",
    operationKey,
    input,
    actorId,
    async (db, session, operationId, leaseLocation) => {
      const location = await leaseLocation(input.locationCode);
      const productVariant = await requireInventoryVariant(
        db,
        session,
        input.variantId,
        false,
      );
      const state = await writeBalanceMovement(db, session, {
        operationId,
        operationIndex: 0,
        ...productVariant,
        locationCode: location.code,
        movementType: "manual_adjustment",
        deltas: {
          onHand: input.quantityDelta,
          reserved: 0,
          damaged: 0,
        },
        reason: input.reason,
        actorId,
        correlationId: operationId,
      });
      return toBalanceDto(state);
    },
  );
}

export function quarantineStock(
  input: InventoryQuantityOperationInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return applyStockOperation(
    "quarantine",
    input,
    operationKey,
    actorId,
    "damage_quarantine",
    (quantity) => ({ onHand: 0, reserved: 0, damaged: quantity }),
  );
}

export function disposeDamagedStock(
  input: InventoryQuantityOperationInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return applyStockOperation(
    "disposal",
    input,
    operationKey,
    actorId,
    "disposal",
    (quantity) => ({ onHand: -quantity, reserved: 0, damaged: -quantity }),
  );
}

export function recordSaleableReturn(
  input: InventoryQuantityOperationInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return applyStockOperation(
    "saleable_return",
    input,
    operationKey,
    actorId,
    "saleable_return",
    (quantity) => ({ onHand: quantity, reserved: 0, damaged: 0 }),
  );
}

export function recordDamagedReturn(
  input: InventoryQuantityOperationInput,
  operationKey: string,
  actorId: string,
): Promise<InventoryBalanceDto> {
  return applyStockOperation(
    "damaged_return",
    input,
    operationKey,
    actorId,
    "damaged_return",
    (quantity) => ({ onHand: quantity, reserved: 0, damaged: quantity }),
  );
}

export function transferStock(
  input: InventoryTransferInput,
  operationKey: string,
  actorId: string,
): Promise<{ source: InventoryBalanceDto; destination: InventoryBalanceDto }> {
  return runIdempotentTransaction(
    "transfer",
    operationKey,
    input,
    actorId,
    async (db, session, operationId, leaseLocation) => {
      await leaseLocation(input.sourceLocationCode);
      await leaseLocation(input.destinationLocationCode);
      const productVariant = await requireInventoryVariant(
        db,
        session,
        input.variantId,
        false,
      );
      const source = await writeBalanceMovement(db, session, {
        operationId,
        operationIndex: 0,
        ...productVariant,
        locationCode: input.sourceLocationCode,
        relatedLocationCode: input.destinationLocationCode,
        movementType: "inter_location_transfer",
        deltas: { onHand: -input.quantity, reserved: 0, damaged: 0 },
        reason: input.reason,
        actorId,
        correlationId: operationId,
      });
      const destination = await writeBalanceMovement(db, session, {
        operationId,
        operationIndex: 1,
        ...productVariant,
        locationCode: input.destinationLocationCode,
        relatedLocationCode: input.sourceLocationCode,
        movementType: "inter_location_transfer",
        deltas: { onHand: input.quantity, reserved: 0, damaged: 0 },
        reason: input.reason,
        actorId,
        correlationId: operationId,
        allowCreate: true,
      });
      return {
        source: toBalanceDto(source),
        destination: toBalanceDto(destination),
      };
    },
  );
}

export async function reserveStock(
  input: StockReservationInput,
  operationKey: string,
): Promise<StockReservationDto> {
  return runIdempotentTransaction(
    "reserve",
    operationKey,
    input,
    "system",
    async (db, session, operationId, leaseLocation) => {
      const lines: StockReservationLine[] = [];
      for (const line of input.lines) {
        await leaseLocation(line.locationCode);
        const productVariant = await requireInventoryVariant(
          db,
          session,
          line.variantId,
        );
        await writeBalanceMovement(db, session, {
          operationId,
          operationIndex: lines.length,
          ...productVariant,
          locationCode: line.locationCode,
          movementType: "stock_reserved",
          deltas: { onHand: 0, reserved: line.quantity, damaged: 0 },
          reason: "Stock reserved",
          actorId: "system",
          correlationId: input.correlationId,
        });
        lines.push({
          ...productVariant,
          locationCode: line.locationCode,
          quantity: line.quantity,
        });
      }
      const now = new Date();
      const reservation: StockReservationDocument = {
        _id: new ObjectId(),
        operationId,
        correlationId: input.correlationId,
        lines,
        state: "pending",
        expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS),
        createdAt: now,
        updatedAt: now,
      };
      await db
        .collection<StockReservationDocument>("stockReservations")
        .insertOne(reservation, { session });
      return toReservationDto(reservation);
    },
  );
}

export async function reserveStockInTransaction(
  db: Db,
  session: import("mongodb").ClientSession,
  input: StockReservationInput,
  operationId: string,
): Promise<StockReservationDto> {
  const lines: StockReservationLine[] = [];
  for (const line of input.lines) {
    const productVariant = await requireInventoryVariant(
      db,
      session,
      line.variantId,
    );
    await writeBalanceMovement(db, session, {
      operationId,
      operationIndex: lines.length,
      ...productVariant,
      locationCode: line.locationCode,
      movementType: "stock_reserved",
      deltas: { onHand: 0, reserved: line.quantity, damaged: 0 },
      reason: "Checkout stock reserved",
      actorId: "system",
      correlationId: input.correlationId,
      allowCreate: false,
    });
    lines.push({
      ...productVariant,
      locationCode: line.locationCode,
      quantity: line.quantity,
    });
  }
  const now = new Date();
  const reservation: StockReservationDocument = {
    _id: new ObjectId(),
    operationId,
    correlationId: input.correlationId,
    lines,
    state: "pending",
    expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS),
    createdAt: now,
    updatedAt: now,
  };
  await db
    .collection<StockReservationDocument>("stockReservations")
    .insertOne(reservation, { session });
  return toReservationDto(reservation);
}

async function transitionReservation(
  reservationId: string,
  operationKey: string,
  to: "committed" | "released" | "expired",
): Promise<StockReservationDto> {
  const input = { reservationId, targetState: to };
  return runIdempotentTransaction(
    to,
    operationKey,
    input,
    "system",
    async (db, session, operationId) => {
      const reservations =
        db.collection<StockReservationDocument>("stockReservations");
      const reservation = await reservations.findOne(
        { _id: new ObjectId(reservationId), state: "pending" },
        { session },
      );
      if (!reservation) {
        const existing = await reservations.findOne(
          { _id: new ObjectId(reservationId) },
          { session },
        );
        if (!existing) throw new InventoryError("not_found");
        throw new InventoryError("reservation_conflict");
      }
      const currentTime = new Date();
      if (
        (to === "committed" && reservation.expiresAt <= currentTime) ||
        (to === "expired" && reservation.expiresAt > currentTime)
      ) {
        throw new InventoryError("reservation_conflict");
      }
      for (let index = 0; index < reservation.lines.length; index += 1) {
        const line = reservation.lines[index];
        const delta =
          to === "committed"
            ? {
                onHand: -line.quantity,
                reserved: -line.quantity,
                damaged: 0,
              }
            : { onHand: 0, reserved: -line.quantity, damaged: 0 };
        await writeBalanceMovement(db, session, {
          operationId,
          operationIndex: index,
          productId: line.productId,
          variantId: line.variantId,
          locationCode: line.locationCode,
          movementType:
            to === "committed"
              ? "sale_committed"
              : to === "expired"
                ? "reservation_released"
                : "reservation_released",
          deltas: delta,
          reason: `Reservation ${to}`,
          actorId: "system",
          correlationId: reservation.correlationId,
          reservationId: reservation._id,
        });
      }
      const updated = await reservations.findOneAndUpdate(
        { _id: reservation._id, state: "pending" },
        { $set: { state: to, updatedAt: new Date() } },
        { returnDocument: "after", session },
      );
      if (!updated) throw new InventoryError("reservation_conflict");
      return toReservationDto(updated);
    },
  );
}

export function releaseStockReservation(
  reservationId: string,
  operationKey: string,
): Promise<StockReservationDto> {
  return transitionReservation(reservationId, operationKey, "released");
}

export function commitStockReservation(
  reservationId: string,
  operationKey: string,
): Promise<StockReservationDto> {
  return transitionReservation(reservationId, operationKey, "committed");
}

export function expireStockReservation(
  reservationId: string,
): Promise<StockReservationDto> {
  return transitionReservation(
    reservationId,
    `expiry:${reservationId}`,
    "expired",
  );
}

export async function transitionStockReservationInTransaction(
  db: Db,
  session: import("mongodb").ClientSession,
  reservationId: string,
  operationId: string,
  to: "committed" | "released",
): Promise<StockReservationDto> {
  const reservations =
    db.collection<StockReservationDocument>("stockReservations");
  const reservation = await reservations.findOne(
    { _id: new ObjectId(reservationId), state: "pending" },
    { session },
  );
  if (!reservation) throw new InventoryError("reservation_conflict");
  if (to === "committed" && reservation.expiresAt <= new Date())
    throw new InventoryError("reservation_conflict");
  for (let index = 0; index < reservation.lines.length; index += 1) {
    const line = reservation.lines[index];
    const deltas =
      to === "committed"
        ? { onHand: -line.quantity, reserved: -line.quantity, damaged: 0 }
        : { onHand: 0, reserved: -line.quantity, damaged: 0 };
    await writeBalanceMovement(db, session, {
      operationId,
      operationIndex: index,
      productId: line.productId,
      variantId: line.variantId,
      locationCode: line.locationCode,
      movementType:
        to === "committed" ? "sale_committed" : "reservation_released",
      deltas,
      reason: `Reservation ${to}`,
      actorId: "system",
      correlationId: reservation.correlationId,
      reservationId: reservation._id,
      allowCreate: false,
    });
  }
  const updated = await reservations.findOneAndUpdate(
    { _id: reservation._id, state: "pending" },
    {
      $set: {
        state: to === "committed" ? "committed" : "released",
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after", session },
  );
  if (!updated) throw new InventoryError("reservation_conflict");
  return toReservationDto(updated);
}

export async function expirePendingReservations(
  now = new Date(),
  limit = 100,
  onlyReservationIds?: string[],
): Promise<{ processed: number; failedIds: string[] }> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Expiry batch limit is outside the allowed range");
  }
  if (
    onlyReservationIds &&
    (onlyReservationIds.length === 0 ||
      onlyReservationIds.length > 500 ||
      onlyReservationIds.some((id) => !/^[a-f0-9]{24}$/u.test(id)))
  ) {
    throw new Error("Reservation filter is outside the allowed range");
  }
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const expired = await db
    .collection<StockReservationDocument>("stockReservations")
    .find(
      {
        state: "pending",
        expiresAt: { $lte: now },
        ...(onlyReservationIds
          ? {
              _id: {
                $in: onlyReservationIds.map((id) => new ObjectId(id)),
              },
            }
          : {}),
      },
      { projection: { _id: 1 }, maxTimeMS: 3_000 },
    )
    .sort({ expiresAt: 1, _id: 1 })
    .limit(limit)
    .toArray();
  const failedIds: string[] = [];
  let processed = 0;
  for (const reservation of expired) {
    try {
      await expireStockReservation(reservation._id.toHexString());
      processed += 1;
    } catch (error) {
      if (
        error instanceof InventoryError &&
        (error.code === "reservation_conflict" || error.code === "not_found")
      ) {
        continue;
      }
      failedIds.push(reservation._id.toHexString());
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          event: "inventory_expiry_failed",
          reservationId: reservation._id.toHexString(),
          errorName: error instanceof Error ? error.name : "UnknownError",
        }),
      );
      break;
    }
  }
  return { processed, failedIds };
}

export async function listInventoryBalances(input: {
  limit: number;
  cursor?: string;
  locationCode?: string;
  variantId?: string;
}): Promise<{ items: InventoryBalanceDto[]; nextCursor: string | null }> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const filter: Record<string, unknown> = {};
  if (input.cursor) filter._id = { $gt: new ObjectId(input.cursor) };
  if (input.locationCode) filter.locationCode = input.locationCode;
  if (input.variantId) filter.variantId = new ObjectId(input.variantId);
  const balances = await db
    .collection<InventoryBalanceDocument>("inventoryBalances")
    .find(filter, {
      projection: {
        _id: 1,
        productId: 1,
        variantId: 1,
        locationCode: 1,
        onHand: 1,
        reserved: 1,
        damaged: 1,
        updatedAt: 1,
      },
      maxTimeMS: 3_000,
    })
    .sort({ _id: 1 })
    .limit(input.limit + 1)
    .toArray();
  const hasMore = balances.length > input.limit;
  const visible = hasMore ? balances.slice(0, input.limit) : balances;
  return {
    items: visible.map(toBalanceDto),
    nextCursor:
      hasMore && visible.length > 0
        ? visible[visible.length - 1]._id.toHexString()
        : null,
  };
}

export async function listInventoryMovements(input: {
  limit: number;
  cursor?: string;
  locationCode?: string;
  variantId?: string;
}): Promise<{ items: InventoryMovementDto[]; nextCursor: string | null }> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const filter: Record<string, unknown> = {};
  if (input.cursor) filter._id = { $lt: new ObjectId(input.cursor) };
  if (input.locationCode) filter.locationCode = input.locationCode;
  if (input.variantId) filter.variantId = new ObjectId(input.variantId);
  const movements = await db
    .collection<InventoryMovementDocument>("inventoryMovements")
    .find(filter, {
      projection: {
        _id: 1,
        productId: 1,
        variantId: 1,
        locationCode: 1,
        relatedLocationCode: 1,
        movementType: 1,
        deltas: 1,
        before: 1,
        after: 1,
        reason: 1,
        actorId: 1,
        correlationId: 1,
        reservationId: 1,
        createdAt: 1,
      },
      maxTimeMS: 3_000,
    })
    .sort({ _id: -1 })
    .limit(input.limit + 1)
    .toArray();
  const hasMore = movements.length > input.limit;
  const visible = hasMore ? movements.slice(0, input.limit) : movements;
  return {
    items: visible.map(toMovementDto),
    nextCursor:
      hasMore && visible.length > 0
        ? visible[visible.length - 1]._id.toHexString()
        : null,
  };
}

export async function reconcileInventoryBalance(input: {
  variantId: string;
  locationCode: string;
}): Promise<{
  balance: InventoryBalanceDto | null;
  ledger: InventoryBalanceState;
  matches: boolean | null;
  complete: boolean;
}> {
  const db = await getAppDatabase();
  await ensureInventoryIndexes(db);
  const variantId = new ObjectId(input.variantId);
  const balance = await db
    .collection<InventoryBalanceDocument>("inventoryBalances")
    .findOne(
      { variantId, locationCode: input.locationCode },
      { maxTimeMS: 3_000 },
    );
  const movements = await db
    .collection<InventoryMovementDocument>("inventoryMovements")
    .aggregate<{
      onHand: number;
      reserved: number;
      damaged: number;
      movementCount: number;
    }>(
      [
        { $match: { variantId, locationCode: input.locationCode } },
        { $limit: MAX_RECONCILIATION_MOVEMENTS + 1 },
        {
          $group: {
            _id: null,
            onHand: { $sum: "$deltas.onHand" },
            reserved: { $sum: "$deltas.reserved" },
            damaged: { $sum: "$deltas.damaged" },
            movementCount: { $sum: 1 },
          },
        },
      ],
      { maxTimeMS: 3_000 },
    )
    .toArray();
  const ledger = movements[0] ?? { onHand: 0, reserved: 0, damaged: 0 };
  const current = balance ? toBalanceDto(balance) : null;
  const complete = ledger.movementCount <= MAX_RECONCILIATION_MOVEMENTS;
  return {
    balance: current,
    ledger: {
      onHand: ledger.onHand,
      reserved: ledger.reserved,
      damaged: ledger.damaged,
    },
    complete,
    matches: complete
      ? (current?.onHand ?? 0) === ledger.onHand &&
        (current?.reserved ?? 0) === ledger.reserved &&
        (current?.damaged ?? 0) === ledger.damaged
      : null,
  };
}

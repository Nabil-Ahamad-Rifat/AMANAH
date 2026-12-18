import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";

vi.mock("server-only", () => ({}));

const integrationUri = process.env.INVENTORY_INTEGRATION_MONGODB_URI;
const integrationDescribe = integrationUri ? describe : describe.skip;

describe("inventory repository replica-set integration", () => {
  let database: Db | undefined;
  let inventory: typeof import("./repository") | undefined;
  let suffix: string;
  let locationCode: string;
  let productId: import("mongodb").ObjectId;
  let variantIds: import("mongodb").ObjectId[];
  let reservationIds: string[];
  const getDatabase = (): Db => {
    if (!database) {
      throw new Error("Inventory integration database is unavailable");
    }
    return database;
  };
  const getInventory = (): typeof import("./repository") => {
    if (!inventory) {
      throw new Error("Inventory integration repository is unavailable");
    }
    return inventory;
  };

  beforeAll(async () => {
    if (!integrationUri) return;
    process.env.APP_ENVIRONMENT = "test";
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.BETTER_AUTH_SECRET =
      "integration-test-secret-value-with-32-characters";
    process.env.MONGODB_DATABASE = "ecommerce_test";
    process.env.MONGODB_URI = integrationUri;
    const probe = new (await import("mongodb")).MongoClient(integrationUri);
    try {
      await probe.connect();
      const topology = await probe.db("admin").command({ hello: 1 });
      if (!topology.setName && topology.msg !== "isdbgrid") {
        throw new Error(
          "INVENTORY_INTEGRATION_MONGODB_URI must target a replica set or mongos",
        );
      }
    } finally {
      await probe.close();
    }

    const databaseModule = await import("@/lib/server/db/database");
    inventory = await import("./repository");
    database = await databaseModule.getAppDatabase();
    suffix = `${Date.now()}${Math.random().toString(16).slice(2, 10)}`;
    locationCode = `IT${suffix.slice(-12).toUpperCase()}`;
    productId = new ObjectId();
    variantIds = [new ObjectId(), new ObjectId(), new ObjectId()];
    reservationIds = [];
    await getInventory().createInventoryLocation({
      code: locationCode,
      name: `Integration ${suffix}`,
    });
    await getDatabase()
      .collection("products")
      .insertOne({
        _id: productId,
        name: `Inventory Integration ${suffix}`,
        slug: `inventory-integration-${suffix}`,
        categoryId: new ObjectId(),
        status: "active",
        basePrice: 100,
        currentPrice: 100,
        currency: "BDT",
        images: [],
        schemaVersion: 1,
        variantCount: 3,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    await getDatabase()
      .collection("productVariants")
      .insertMany(
        variantIds.map((id, index) => ({
          _id: id,
          productId,
          sku: `IT-${suffix}-${index}`,
          attributes: {},
          status: "active",
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      );
  }, 60_000);

  afterAll(async () => {
    if (!database || !variantIds || !suffix) return;
    const variantFilter = { variantId: { $in: variantIds } };
    const db = getDatabase();
    const movements = await db
      .collection<{ operationId: string; variantId: ObjectId }>(
        "inventoryMovements",
      )
      .find(variantFilter, { projection: { operationId: 1 } })
      .toArray();
    const operationIds = [
      ...new Set([
        ...movements.map((movement) => movement.operationId),
        `expired:system:expiry:${reservationIds[0] ?? ""}`,
        `expired:system:expiry:${reservationIds[1] ?? ""}`,
      ]),
    ].filter((operationId) => !operationId.endsWith(":"));
    await Promise.all([
      db.collection<{ _id: string }>("inventoryOperations").deleteMany({
        $or: [{ _id: { $in: operationIds } }, { _id: { $regex: suffix } }],
      }),
      db
        .collection("stockReservations")
        .deleteMany({ correlationId: { $regex: suffix } }),
      db.collection("inventoryMovements").deleteMany(variantFilter),
      db.collection("inventoryBalances").deleteMany(variantFilter),
      db.collection("productVariants").deleteMany({ _id: { $in: variantIds } }),
      db.collection("products").deleteOne({ _id: productId }),
      db
        .collection<{ _id: string }>("inventoryLocations")
        .deleteOne({ _id: locationCode }),
    ]);
  }, 60_000);

  integrationDescribe("transactions and reservation recovery", () => {
    it("allows exactly one concurrent reservation for the final unit", async () => {
      const [variantId] = variantIds;
      await getInventory().setOpeningBalance(
        {
          variantId: variantId.toHexString(),
          locationCode,
          quantity: 1,
          reason: "Verified integration opening count",
        },
        `opening-${suffix}`,
        `integration-user-${suffix}`,
      );

      const results = await Promise.allSettled([
        getInventory().reserveStock(
          {
            correlationId: `inventory-integration-${suffix}-a`,
            lines: [
              {
                variantId: variantId.toHexString(),
                locationCode,
                quantity: 1,
              },
            ],
          },
          `reserve-a-${suffix}`,
        ),
        getInventory().reserveStock(
          {
            correlationId: `inventory-integration-${suffix}-b`,
            lines: [
              {
                variantId: variantId.toHexString(),
                locationCode,
                quantity: 1,
              },
            ],
          },
          `reserve-b-${suffix}`,
        ),
      ]);
      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );
      expect(successful).toHaveLength(1);
      const reservation =
        successful[0].status === "fulfilled" ? successful[0].value : null;
      if (!reservation) throw new Error("Expected one successful reservation");
      reservationIds.push(reservation.id);

      const [balance] = (
        await getInventory().listInventoryBalances({
          limit: 1,
          locationCode,
          variantId: variantId.toHexString(),
        })
      ).items;
      expect(balance).toMatchObject({
        onHand: 1,
        reserved: 1,
        damaged: 0,
        available: 0,
      });

      const released = await getInventory().releaseStockReservation(
        reservation.id,
        `release-${suffix}`,
      );
      const repeatedRelease = await getInventory().releaseStockReservation(
        reservation.id,
        `release-${suffix}`,
      );
      expect(repeatedRelease).toEqual(released);
      const reconciliation = await getInventory().reconcileInventoryBalance({
        variantId: variantId.toHexString(),
        locationCode,
      });
      expect(reconciliation).toMatchObject({
        complete: true,
        matches: true,
      });
    }, 60_000);

    it("expires a stale pending reservation without double-releasing stock", async () => {
      const variantId = variantIds[1];
      await getInventory().setOpeningBalance(
        {
          variantId: variantId.toHexString(),
          locationCode,
          quantity: 1,
          reason: "Verified integration opening count",
        },
        `opening-second-${suffix}`,
        `integration-user-${suffix}`,
      );
      const reservation = await getInventory().reserveStock(
        {
          correlationId: `inventory-integration-${suffix}-expiry`,
          lines: [
            {
              variantId: variantId.toHexString(),
              locationCode,
              quantity: 1,
            },
          ],
        },
        `reserve-expiry-${suffix}`,
      );
      reservationIds.push(reservation.id);
      await getDatabase()
        .collection("stockReservations")
        .updateOne(
          { _id: new ObjectId(reservation.id) },
          { $set: { expiresAt: new Date(Date.now() - 1_000) } },
        );

      const firstRun = await getInventory().expirePendingReservations(
        new Date(),
        100,
        [reservation.id],
      );
      const secondRun = await getInventory().expirePendingReservations(
        new Date(),
        100,
        [reservation.id],
      );
      expect(firstRun.processed).toBe(1);
      expect(secondRun.processed).toBe(0);
      const [balance] = (
        await getInventory().listInventoryBalances({
          limit: 1,
          locationCode,
          variantId: variantId.toHexString(),
        })
      ).items;
      expect(balance).toMatchObject({
        onHand: 1,
        reserved: 0,
        available: 1,
      });
    }, 60_000);

    it("rolls back earlier lines when a later reservation line fails", async () => {
      const fundedVariantId = variantIds[1];
      const unavailableVariantId = variantIds[2];
      const before = await getDatabase()
        .collection("inventoryMovements")
        .countDocuments({
          variantId: fundedVariantId,
          locationCode,
        });

      await expect(
        getInventory().reserveStock(
          {
            correlationId: `inventory-integration-${suffix}-rollback`,
            lines: [
              {
                variantId: fundedVariantId.toHexString(),
                locationCode,
                quantity: 1,
              },
              {
                variantId: unavailableVariantId.toHexString(),
                locationCode,
                quantity: 1,
              },
            ],
          },
          `reserve-rollback-${suffix}`,
        ),
      ).rejects.toMatchObject({ code: "insufficient_stock" });

      const after = await getDatabase()
        .collection("inventoryMovements")
        .countDocuments({
          variantId: fundedVariantId,
          locationCode,
        });
      const [balance] = (
        await getInventory().listInventoryBalances({
          limit: 1,
          locationCode,
          variantId: fundedVariantId.toHexString(),
        })
      ).items;
      expect(after).toBe(before);
      expect(balance).toMatchObject({
        onHand: 1,
        reserved: 0,
        available: 1,
      });
    }, 60_000);
  });
});

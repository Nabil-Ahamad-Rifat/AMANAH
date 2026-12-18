import { MongoClient } from "mongodb";

const { APP_ENVIRONMENT, MONGODB_DATABASE, MONGODB_URI } = process.env;

if (!["development", "test", "production"].includes(APP_ENVIRONMENT ?? "")) {
  throw new Error("APP_ENVIRONMENT must be set to a valid environment");
}
if (MONGODB_DATABASE !== `ecommerce_${APP_ENVIRONMENT}`) {
  throw new Error("MONGODB_DATABASE must match APP_ENVIRONMENT");
}
if (!MONGODB_URI || !/^mongodb(?:\+srv)?:\/\//u.test(MONGODB_URI)) {
  throw new Error("A valid MONGODB_URI is required");
}

const uri = new URL(MONGODB_URI);
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const tlsValues = [
  ...uri.searchParams.getAll("tls"),
  ...uri.searchParams.getAll("ssl"),
];
const tlsEnabled =
  tlsValues.length === 0
    ? MONGODB_URI.startsWith("mongodb+srv://")
    : tlsValues.every((value) => ["true", "1"].includes(value.toLowerCase()));
if (!localHosts.has(uri.hostname) && !tlsEnabled) {
  throw new Error("Remote MongoDB connections must use TLS");
}

const client = new MongoClient(MONGODB_URI, {
  maxPoolSize: 2,
  serverSelectionTimeoutMS: 5_000,
});
try {
  await client.connect();
  const locations = client
    .db(MONGODB_DATABASE)
    .collection("inventoryLocations");
  await locations.createIndex(
    { code: 1 },
    { name: "inventory_locations_code_unique", unique: true },
  );
  await locations.updateOne(
    { _id: "MAIN" },
    {
      $setOnInsert: {
        code: "MAIN",
        name: "Main Warehouse",
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
  console.info("Default inventory location verified. No stock was added.");
} finally {
  await client.close();
}

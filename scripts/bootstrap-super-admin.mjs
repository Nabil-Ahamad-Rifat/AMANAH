import { MongoClient } from "mongodb";

const {
  APP_ENVIRONMENT,
  BOOTSTRAP_ADMIN_EMAIL,
  MONGODB_DATABASE,
  MONGODB_URI,
} = process.env;

if (!["development", "test", "production"].includes(APP_ENVIRONMENT ?? "")) {
  throw new Error("APP_ENVIRONMENT must be set to a valid environment");
}
if (MONGODB_DATABASE !== `ecommerce_${APP_ENVIRONMENT}`) {
  throw new Error("MONGODB_DATABASE must match APP_ENVIRONMENT");
}
if (!BOOTSTRAP_ADMIN_EMAIL || !MONGODB_URI) {
  throw new Error("BOOTSTRAP_ADMIN_EMAIL and MONGODB_URI are required");
}

const client = new MongoClient(MONGODB_URI, { maxPoolSize: 2 });
const database = client.db(MONGODB_DATABASE);
const users = database.collection("user");
const sessions = database.collection("session");
const bootstrapRecords = database.collection("authBootstrap");
const adminEmail = BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase();

async function provision(session) {
  const existingAdmin = await users.findOne(
    { role: "super_admin" },
    { projection: { _id: 1 }, session },
  );
  if (existingAdmin) {
    throw new Error("A super admin already exists");
  }

  const user = await users.findOne(
    { email: adminEmail },
    {
      projection: { _id: 1, emailVerified: 1, twoFactorEnabled: 1 },
      session,
    },
  );
  if (!user || user.emailVerified !== true || user.twoFactorEnabled !== true) {
    throw new Error(
      "Bootstrap account must exist, have a verified email, and have verified MFA enabled",
    );
  }

  await bootstrapRecords.insertOne(
    {
      _id: "initial-super-admin",
      userId: user._id,
      createdAt: new Date(),
    },
    { session },
  );
  await users.updateOne(
    { _id: user._id },
    { $set: { role: "super_admin", updatedAt: new Date() } },
    { session },
  );
  await sessions.deleteMany({ userId: user._id }, { session });
}

try {
  await client.connect();
  if (APP_ENVIRONMENT === "production") {
    const session = client.startSession();
    try {
      await session.withTransaction(() => provision(session));
    } finally {
      await session.endSession();
    }
  } else {
    await provision(undefined);
  }
  console.info(
    "Initial super admin provisioned. Sign in again to activate the role.",
  );
} finally {
  await client.close();
}

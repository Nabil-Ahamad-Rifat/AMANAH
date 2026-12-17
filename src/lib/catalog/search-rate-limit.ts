import "server-only";

import { createHmac } from "node:crypto";
import { MongoServerError } from "mongodb";
import { getAppDatabase } from "@/lib/server/db/database";
import { getServerEnvironment } from "@/lib/server/environment";

const windowMs = 60_000;
const maximumRequests = 60;
let ttlIndex: Promise<string> | undefined;

async function ensureIndex(): Promise<void> {
  if (!ttlIndex) {
    ttlIndex = getAppDatabase()
      .then((db) =>
        db
          .collection("catalogSearchLimits")
          .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      )
      .catch((error: unknown) => {
        ttlIndex = undefined;
        throw error;
      });
  }
  await ttlIndex;
}

function getClientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const address = (forwarded?.split(",")[0] ?? realIp ?? "unknown").trim();
  const normalized = address.length <= 64 ? address : "invalid";
  return createHmac("sha256", getServerEnvironment().BETTER_AUTH_SECRET)
    .update(normalized)
    .digest("hex");
}

export async function isCatalogSearchAllowed(
  request: Request,
  now = Date.now(),
): Promise<boolean> {
  await ensureIndex();
  const bucket = Math.floor(now / windowMs);
  const id = `${getClientKey(request)}:${bucket}`;
  const collection = (await getAppDatabase()).collection<{
    _id: string;
    count: number;
    expiresAt: Date;
  }>("catalogSearchLimits");
  try {
    const result = await collection.findOneAndUpdate(
      { _id: id },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) },
      },
      { upsert: true, returnDocument: "after" },
    );
    return (result?.count ?? 0) <= maximumRequests;
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) {
      throw error;
    }
    const result = await collection.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 } },
      { returnDocument: "after" },
    );
    return (result?.count ?? maximumRequests + 1) <= maximumRequests;
  }
}

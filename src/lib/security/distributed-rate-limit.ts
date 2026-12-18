import "server-only";

import { ObjectId } from "mongodb";
import { getAppDatabase } from "@/lib/server/db/database";

type AbuseCounter = {
  _id: ObjectId;
  key: string;
  count: number;
  expiresAt: Date;
};

let indexPromise: Promise<void> | undefined;

export async function consumeAbuseLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<{ allowed: boolean; remaining: number }> {
  const db = await getAppDatabase();
  if (!indexPromise) {
    indexPromise = db
      .collection<AbuseCounter>("abuseCounters")
      .createIndexes([
        {
          key: { key: 1 },
          name: "abuse_counters_key_unique",
          unique: true,
        },
        {
          key: { expiresAt: 1 },
          name: "abuse_counters_expires_ttl",
          expireAfterSeconds: 0,
        },
      ])
      .then(() => undefined)
      .catch((error) => {
        indexPromise = undefined;
        throw error;
      });
  }
  await indexPromise;
  const now = new Date();
  const result = await db
    .collection<AbuseCounter>("abuseCounters")
    .findOneAndUpdate(
      { key: input.key, expiresAt: { $gt: now } },
      { $inc: { count: 1 } },
      { returnDocument: "after" },
    );
  if (result) {
    return {
      allowed: result.count <= input.limit,
      remaining: Math.max(0, input.limit - result.count),
    };
  }
  const inserted = await db.collection<AbuseCounter>("abuseCounters").updateOne(
    { key: input.key },
    {
      $set: {
        count: 1,
        expiresAt: new Date(now.getTime() + input.windowSeconds * 1000),
      },
    },
    { upsert: true },
  );
  if (!inserted.acknowledged) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: input.limit - 1 };
}

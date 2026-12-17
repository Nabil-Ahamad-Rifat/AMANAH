import "server-only";

import { MongoClient, type Db } from "mongodb";
import { getServerEnvironment } from "@/lib/server/environment";

type MongoClientCache = {
  client?: MongoClient;
  connectPromise?: Promise<MongoClient>;
};

const globalForMongo = globalThis as typeof globalThis & {
  appMongoCache?: MongoClientCache;
};

const cache = (globalForMongo.appMongoCache ??= {});

export async function getAppMongoClient(): Promise<MongoClient> {
  const { MONGODB_URI, MONGODB_DATABASE } = getServerEnvironment();
  if (!cache.connectPromise) {
    cache.client = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 10_000,
      socketTimeoutMS: 45_000,
      maxIdleTimeMS: 30_000,
    });
    cache.connectPromise = cache.client.connect().catch((error: unknown) => {
      cache.client = undefined;
      cache.connectPromise = undefined;
      throw error;
    });
  }
  await cache.connectPromise;
  if (!cache.client) throw new Error("MongoDB client is not initialized");
  return cache.client;
}

export async function getAppDatabase(): Promise<Db> {
  const { MONGODB_DATABASE } = getServerEnvironment();
  const client = await getAppMongoClient();
  return client.db(MONGODB_DATABASE);
}

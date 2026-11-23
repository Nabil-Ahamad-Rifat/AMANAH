import "server-only";

import mongoose from "mongoose";
import { getServerEnvironment } from "@/lib/server/environment";

type MongooseCache = {
  connectionPromise: Promise<typeof mongoose> | null;
  listenerRegistered: boolean;
};

const globalForMongoose = globalThis as typeof globalThis & {
  mongooseCache?: MongooseCache;
};

const cache =
  globalForMongoose.mongooseCache ??
  (globalForMongoose.mongooseCache = {
    connectionPromise: null,
    listenerRegistered: false,
  });

export async function connectToMongo(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (!cache.listenerRegistered) {
    mongoose.connection.on("disconnected", () => {
      cache.connectionPromise = null;
    });
    cache.listenerRegistered = true;
  }

  if (!cache.connectionPromise) {
    const { MONGODB_URI, MONGODB_DATABASE } = getServerEnvironment();

    cache.connectionPromise = mongoose
      .connect(MONGODB_URI, {
        dbName: MONGODB_DATABASE,
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 5_000,
        connectTimeoutMS: 10_000,
        socketTimeoutMS: 45_000,
        maxIdleTimeMS: 30_000,
      })
      .catch((error: unknown) => {
        cache.connectionPromise = null;
        throw error;
      });
  }

  await cache.connectionPromise;
  return mongoose;
}

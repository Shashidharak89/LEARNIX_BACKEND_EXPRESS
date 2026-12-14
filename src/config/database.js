import mongoose from "mongoose";
import { env } from "./env.js";

let connectionPromise = null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectionPromise) return connectionPromise;

  const mongoUri = env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MongoDB is not configured: set MONGO_URI (or MONGODB_URI) for the Express server.");
  }

  connectionPromise = mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
    .then((conn) => {
      console.log(`[Database] MongoDB connected: ${conn.connection.host}`);
      return conn.connection;
    })
    .catch((error) => {
      console.error("[Database] MongoDB connection error:", error.message);
      throw error;
    })
    .finally(() => { connectionPromise = null; });

  return connectionPromise;
}

mongoose.connection.on("disconnected", () => {
  console.warn("[Database] MongoDB disconnected");
});

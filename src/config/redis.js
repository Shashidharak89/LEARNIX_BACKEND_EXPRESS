import Redis from "ioredis";
import { env } from "./env.js";

let redisClient = null;

if (env.REDIS_URL) {
  try {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      connectTimeout: 5000,
      commandTimeout: 2000,
      enableOfflineQueue: false,
      retryStrategy(times) {
        return Math.min(times * 200, 5000);
      },
    });
    redisClient.on("connect", () => {
      console.log("[Redis] Connected to Redis server");
    });

    redisClient.on("ready", () => {
      console.log("[Redis] Redis client ready");
    });

    redisClient.on("error", (err) => {
      console.error("[Redis Error]:", err.message);
    });
  } catch (err) {
    console.error("[Redis Initialization Error]:", err.message);
    redisClient = null;
  }
} else {
  console.warn("[Redis Warning]: REDIS_URL not configured. Cache will be bypassed.");
}

export default redisClient;

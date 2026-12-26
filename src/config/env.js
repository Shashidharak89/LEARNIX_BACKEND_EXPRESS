import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

// Resolve .env from this backend project, independent of the process cwd.
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

const trustProxyRaw = process.env.TRUST_PROXY_HOPS;
const trustProxyHops = trustProxyRaw == null ? 1 : Number.parseInt(trustProxyRaw, 10);

export const env = {
  TRUST_PROXY_HOPS: Number.isInteger(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 1,
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: process.env.PORT || 5000,
  MONGO_URI: process.env.MONGO_URI || process.env.MONGODB_URI || "",
  CLOUDINARY_NAME: process.env.CLOUDINARY_NAME || process.env.CLOUDINARY_CLOUD_NAME || "",
  CLOUDINARY_KEY: process.env.CLOUDINARY_KEY || process.env.CLOUDINARY_API_KEY || "",
  CLOUDINARY_SECRET: process.env.CLOUDINARY_SECRET || process.env.CLOUDINARY_API_SECRET || "",
  REDIS_URL: process.env.REDIS_URL || "",
  SECRET_KEY: process.env.SECRET_KEY || process.env.JWT_SECRET || "",
  JWT_SECRET: process.env.SECRET_KEY || process.env.JWT_SECRET || "",
  CLIENT_URL: process.env.CLIENT_URL || process.env.NEXT_PUBLIC_APP_URL || "*",
  AWS_REGION: process.env.AWS_REGION || "ap-south-1",
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || "",
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || "",
  DYNAMODB_KEEP_TABLE: process.env.DYNAMODB_KEEP_TABLE || "LearnixKeep",
  DYNAMODB_LEARN_LATER_TABLE: process.env.DYNAMODB_LEARN_LATER_TABLE || "LearnixLearnLater",
  DYNAMODB_SEARCHES_TABLE: process.env.DYNAMODB_SEARCHES_TABLE || "LearnixSearches",
  DYNAMODB_USER_ACTIVITIES_TABLE: process.env.DYNAMODB_USER_ACTIVITIES_TABLE || "LearnixUserActivities",
};

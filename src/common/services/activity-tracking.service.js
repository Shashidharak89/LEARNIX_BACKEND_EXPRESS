import crypto from "node:crypto";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, SEARCHES_TABLE, USER_ACTIVITIES_TABLE } from "../../modules/library/dynamodb.js";

const APP_SUFFIX = " (android app)";
const recentSearches = new Map();

const categories = [
  [/^\/api\/(?:sm|study-materials)(?:\/|$)/, "Study materials"],
  [/^\/api\/qp(?:\/|$)/, "Question papers"],
  [/^\/api\/(?:resources|work)(?:\/|$)/, "Resources"],
  [/^\/api\/updates?(?:\/|$)/, "Updates"],
  [/^\/api\/auth(?:\/|$)/, "Account"],
  [/^\/api\/(?:user|me)(?:\/|$)/, "Account"],
  [/^\/api\/library(?:\/|$)/, "Library"],
  [/^\/api\/notifications?(?:\/|$)/, "Notifications"],
];

function activityForRequest(req) {
  const path = String(req.path || "").split("?")[0];
  const category = categories.find(([pattern]) => pattern.test(path))?.[1];
  if (!category) return null;
  const parts = path.split("/").filter(Boolean).slice(1);
  const detail = parts.filter((part) => !/^v\d+$/i.test(part)).join(" / ");
  const pageName = `${category}${detail ? ` / ${detail}` : ""}${APP_SUFFIX}`.slice(0, 120);
  const user = req.user;
  const now = new Date();
  const retention = Number(process.env.ACTIVITY_RETENTION_DAYS || 90);
  const retentionDays = Number.isSafeInteger(retention) && retention > 0 ? retention : 90;
  return {
    userId: String(user._id || user.id),
    sortKey: `${now.toISOString()}#${crypto.randomUUID()}`,
    feed: "recent",
    activityId: crypto.randomUUID(),
    timestamp: now.toISOString(),
    expiresAt: Math.floor(now.getTime() / 1000) + retentionDays * 86400,
    userName: String(user.name || user.usn || "Learnix user").slice(0, 120),
    userUsn: String(user.usn || "").slice(0, 80),
    userRole: ["admin", "superadmin"].includes(user.role) ? user.role : "user",
    profileImage: user.profileimg || user.profileImage || "",
    activityType: req.method === "GET" ? "visit" : "action",
    resourceType: `${category}${APP_SUFFIX}`.slice(0, 80),
    pageName,
    pagePath: path.slice(0, 200),
    searchText: `${user.name || ""} ${user._id} ${pageName} ${path}`.toLowerCase().slice(0, 500),
  };
}

export function trackSuccessfulAuthenticatedResponse(req, res, next) {
  try {
    if (req.user?._id || req.user?.id) {
      const event = activityForRequest(req);
      if (event) res.once("finish", () => {
        if (res.statusCode < 400) writeActivity(event);
      });
    }
  } catch (error) {
    console.warn("[Activity] Tracking skipped:", error?.message || error);
  }
  return next();
}

function writeActivity(item) {
  Promise.resolve()
    .then(() => docClient.send(new PutCommand({ TableName: USER_ACTIVITIES_TABLE, Item: item })))
    .catch((error) => console.warn("[Activity] Could not record request:", error?.message || error));
}

export function trackSearches(req, res, next) {
  try {
    const keyword = req.query?.keyword ?? req.query?.q ?? req.query?.query ?? req.query?.search;
    if (typeof keyword === "string" && keyword.trim()) recordRequestSearch(req, keyword);
  } catch (error) {
    console.warn("[Search] Tracking skipped:", error?.message || error);
  }
  return next();
}

function searchSource(path) {
  if (/^\/api\/(?:home-search|hero-search)(?:\/|$)/.test(path)) return "home";
  if (/^\/api\/(?:sm|study-materials)(?:\/|$)/.test(path)) return "study materials";
  if (/^\/api\/qp(?:\/|$)/.test(path)) return "question papers";
  if (/^\/api\/(?:resources|work)(?:\/|$)/.test(path)) return "resources";
  if (/^\/api\/updates?(?:\/|$)/.test(path)) return "updates";
  if (/^\/api\/user(?:\/|$)/.test(path)) return "users";
  return null;
}

export function recordRequestSearch(req, keyword) {
  try {
  const cleanKeyword = String(keyword ?? "").trim().replace(/^["']|["']$/g, "").trim();
  const source = searchSource(req.originalUrl || req.path || "");
  if (!cleanKeyword || !source) return;
  const userId = req.user?._id ? String(req.user._id) : null;
  const ip = req.ip || req.socket?.remoteAddress || null;
  const dedupeKey = `${userId || ip || "anon"}::${source}::${cleanKeyword.toLowerCase()}`;
  const now = Date.now();
  const previous = recentSearches.get(dedupeKey);
  if (previous && now - previous < 3000) return;
  recentSearches.set(dedupeKey, now);
  if (recentSearches.size > 500) {
    for (const [key, value] of recentSearches) if (now - value > 6000) recentSearches.delete(key);
  }
  const userAgent = String(req.get("user-agent") || "");
  const osHint = String(req.get("x-device-os") || "").toLowerCase();
  const ua = userAgent.toLowerCase();
  const os = /android/.test(osHint) || ua.includes("android") ? "Android"
    : /ios|iphone|ipad/.test(osHint) || /iphone|ipad|ipod/.test(ua) ? "iOS"
      : /windows/.test(ua) ? "Windows" : /macintosh|mac os/.test(ua) ? "macOS" : /linux/.test(ua) ? "Linux" : "Unknown";
  const timestamp = new Date().toISOString();
  const item = {
    id: `srch_${now}_${crypto.randomBytes(5).toString("hex")}`,
    entityType: "search",
    keyword: cleanKeyword.slice(0, 500),
    source: `${source}${APP_SUFFIX}`,
    userId,
    userEmail: req.user?.email || null,
    usn: req.user?.usn || null,
    os,
    timestamp: now,
    createdAt: timestamp,
    ip,
    userAgent: userAgent.slice(0, 300) || null,
  };
  Promise.resolve()
    .then(() => docClient.send(new PutCommand({ TableName: SEARCHES_TABLE, Item: item })))
    .catch((error) => console.warn("[Search] Could not record query:", error?.message || error));
  } catch (error) {
    console.warn("[Search] Could not prepare query record:", error?.message || error);
  }
}


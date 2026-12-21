import express from "express";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { authenticate } from "../../common/middleware/authenticate.js";
import NotificationToken from "../../models/notifications/NotificationToken.js";
import NotificationRecord from "../../models/notifications/NotificationRecord.js";
import User from "../../models/user/User.js";
import redis from "../../config/redis.js";
import { sendRecord } from "./notifications.service.js";

const router = express.Router();
const isAdmin = user => ["admin", "superadmin"].includes(String(user?.role || "").toLowerCase());
const adminOnly = (req, res, next) => isAdmin(req.user) ? next() : res.status(403).json({ success: false, error: "Administrator access required." });
const uid = req => String(req.user._id);
const noStore = (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); };
const destinationValid = value => !value || (/^https:\/\/(www\.learnixweb\.duckdns\.org|learnix\.dev|www\.learnix\.dev)\/(updates\/[^\s?#]+|resources\/[^\s?#]+|works\/[^\s?#]+|qp\/[^\s?#]+|materials(?:\/share)?)(?:\?[^\s#]*)?$/.test(value));
const imageValid = value => !value || (/^https:\/\//i.test(value) && value.length <= 2048);
function validatePayload(body, { scheduled = false } = {}) {
  const title = String(body?.title || "").trim(), message = String(body?.message || "").trim();
  const imageUrl = String(body?.imageUrl || "").trim(), destination = String(body?.destination || "").trim();
  const audience = String(body?.audience || "all");
  if (!title || title.length > 80 || !message || message.length > 500) return { error: "Title (1–80) and message (1–500) are required." };
  if (!imageValid(imageUrl)) return { error: "Image URL must be a valid HTTPS URL." };
  if (!destinationValid(destination)) return { error: "Destination must be a Learnix link to a supported page." };
  if (!["all", "user"].includes(audience)) return { error: "Audience must be all or user." };
  if (audience === "user" && !mongoose.isValidObjectId(body.targetUserId)) return { error: "A valid targetUserId is required for a user notification." };
  let scheduledAt = null;
  if (scheduled) {
    scheduledAt = new Date(body.scheduledAt);
    if (!body.scheduledAt || !Number.isFinite(scheduledAt.getTime()) || scheduledAt <= new Date()) return { error: "scheduledAt must be a valid future UTC timestamp." };
    if (scheduledAt.getTime() > Date.now() + 365 * 24 * 60 * 60_000) return { error: "Notifications cannot be scheduled more than a year ahead." };
  }
  return { title, message, imageUrl, destination, audience, targetUserId: audience === "user" ? body.targetUserId : null, scheduledAt };
}

router.use("/notifications", authenticate, express.json({ limit: "16kb" }), noStore);
router.post("/notifications/register-token", async (req, res, next) => {
  try {
    const token = String(req.body?.token || "").trim();
    const deviceId = String(req.body?.deviceId || "").trim();
    const topicOptIn = req.body?.topicOptIn !== false && req.body?.topicOptIn !== "false";
    if (token.length < 50 || token.length > 4096 || !deviceId || deviceId.length > 128) return res.status(400).json({ success: false, error: "A valid token and deviceId are required." });
    const saved = await NotificationToken.findOneAndUpdate(
      { token },
      { $set: { userId: req.user._id, deviceId, topicOptIn, lastRegisteredAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (topicOptIn) {
      const { getMessaging } = await import("firebase-admin/messaging");
      const { getApp, getApps, initializeApp, applicationDefault } = await import("firebase-admin/app");
      if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || "learnix-learn-smarter" });
      await getMessaging(getApp()).subscribeToTopic([token], "learnix_all_users");
    }
    res.status(200).json({ success: true, registered: Boolean(saved), topicOptIn });
  } catch (error) { next(error); }
});

router.delete("/notifications/remove-token", async (req, res, next) => {
  try {
    const token = String(req.body?.token || "").trim();
    if (!token) return res.status(400).json({ success: false, error: "token is required." });
    const device = await NotificationToken.findOne({ token, userId: req.user._id }).select("+token");
    if (device) {
      await NotificationToken.deleteOne({ _id: device._id });
    }
    res.json({ success: true, removed: Boolean(device) });
  } catch (error) { next(error); }
});

router.use("/admin", authenticate, express.json({ limit: "16kb" }), noStore, adminOnly);
const recentRequests = new Map();
async function rateLimitAdmin(req, res, next) {
  const id = uid(req), now = Date.now();
  try {
    if (redis) {
      const key = `notifications:admin-send:${id}`;
      const count = await redis.incr(key);
      if (count === 1) await redis.pexpire(key, 2500);
      if (count > 1) return res.status(429).json({ success: false, error: "Please wait before sending another notification." });
      return next();
    }
  } catch (error) { console.warn("[Notifications] Redis rate limit unavailable; using local fallback:", error.message); }
  const previous = recentRequests.get(id) || 0;
  if (now - previous < 2500) return res.status(429).json({ success: false, error: "Please wait before sending another notification." });
  recentRequests.set(id, now); next();
}
router.get("/admin/notifications/users", async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim().slice(0, 100);
    if (query.length < 2) return res.json({ success: true, users: [] });
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escaped}`, "i");
    const conditions = [{ name: pattern }, { usn: pattern }, { email: pattern }];
    if (mongoose.isValidObjectId(query)) conditions.push({ _id: query });
    const users = await User.find({ $or: conditions }).select("name usn email").sort({ name: 1 }).limit(10).lean();
    res.json({ success: true, users: users.map(user => ({ id: String(user._id), name: user.name || "", usn: user.usn || "", email: user.email || null })) });
  } catch (error) { next(error); }
});
async function createRecord(req, values, { scheduled = false, audienceOverride = null } = {}) {
  const audience = audienceOverride || values.audience;
  const idempotencyKey = String(req.body?.idempotencyKey || randomUUID()).slice(0, 128);
  const existing = await NotificationRecord.findOne({ idempotencyKey });
  if (existing) return { record: existing, created: false };
  try {
    const record = await NotificationRecord.create({ ...values, audience, targetUserId: audience === "user" ? values.targetUserId : null,
      notificationType: audienceOverride === "test" ? "test" : "manual", createdBy: req.user._id, idempotencyKey,
      status: scheduled ? "pending" : "processing", scheduledAt: scheduled ? values.scheduledAt : new Date(),
      leaseUntil: scheduled ? null : new Date(Date.now() + 120_000) });
    return { record, created: true };
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const record = await NotificationRecord.findOne({ idempotencyKey });
    if (!record) throw error;
    return { record, created: false };
  }
}
router.post("/admin/notifications/send", rateLimitAdmin, async (req, res, next) => {
  try {
    const values = validatePayload(req.body);
    if (values.error) return res.status(400).json({ success: false, error: values.error });
    const { record, created } = await createRecord(req, values);
    if (created) await sendRecord(record);
    res.status(200).json({ success: true, item: record, delivery: "FCM accepted; device delivery is not confirmed." });
  } catch (error) { next(error); }
});
router.post("/admin/notifications/test", rateLimitAdmin, async (req, res, next) => {
  try {
    const values = validatePayload({ ...req.body, audience: "all" });
    if (values.error) return res.status(400).json({ success: false, error: values.error });
    const { record, created } = await createRecord(req, values, { audienceOverride: "test" });
    if (created) await sendRecord(record);
    res.status(200).json({ success: true, item: record, delivery: "FCM accepted; device delivery is not confirmed." });
  } catch (error) { next(error); }
});
router.post("/admin/notifications/schedule", rateLimitAdmin, async (req, res, next) => {
  try {
    const values = validatePayload(req.body, { scheduled: true });
    if (values.error) return res.status(400).json({ success: false, error: values.error });
    const { record: item } = await createRecord(req, values, { scheduled: true });
    res.status(201).json({ success: true, item });
  } catch (error) { next(error); }
});
router.get("/admin/notifications/history", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const search = String(req.query.search || "").trim().slice(0, 100);
    const filter = search ? { $or: [ { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }, { message: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } } ] } : {};
    const [items, total] = await Promise.all([
      NotificationRecord.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select("-fcmMessageIds -leaseUntil").lean(),
      NotificationRecord.countDocuments(filter),
    ]);
    res.json({ success: true, items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (error) { next(error); }
});
router.delete("/admin/notifications/schedule/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.sendStatus(404);
    const item = await NotificationRecord.findOneAndUpdate({ _id: req.params.id, status: "pending" }, { $set: { status: "cancelled" } }, { new: true });
    if (!item) return res.status(409).json({ success: false, error: "Schedule is no longer pending." });
    res.json({ success: true, item });
  } catch (error) { next(error); }
});

export default router;

import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { isIP } from "node:net";
import UserLoginInfo from "../../models/user/UserLoginInfo.js";
import User from "../../models/user/User.js";
import redis from "../../config/redis.js";
import { getJwtSecret } from "../../common/utils/auth.helper.js";

const key = id => `auth:session:${id}`;
const MAX_ACTIVE_SESSIONS = 5;
const hashToken = value => crypto.createHash("sha256").update(value).digest("hex");

function normalizeIpAddress(value) {
  let address = String(value || "").trim();
  if (!address) return null;
  if (address.startsWith("[")) address = address.slice(1, address.indexOf("]") > 0 ? address.indexOf("]") : undefined);
  if (address.toLowerCase().startsWith("::ffff:")) address = address.slice(7);
  return isIP(address) ? address : null;
}

function isLoopbackIp(address) {
  return address === "::1" || address === "0:0:0:0:0:0:0:1" || /^127\./.test(address);
}

function clientIpAddress(req) {
  const address = normalizeIpAddress(req.ip) || normalizeIpAddress(req.socket?.remoteAddress);
  return address && !isLoopbackIp(address) ? address : "unknown";
}

async function withUserLock(userId, callback) {
  if (!redis) return callback();
  const lockKey = `auth:user-lock:${userId}`;
  const lockValue = crypto.randomUUID();
  let acquired = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await redis.set(lockKey, lockValue, "PX", 30000, "NX") === "OK") {
      acquired = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!acquired) throw new Error("Could not acquire user session lock.");
  try {
    return await callback();
  } finally {
    await redis.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, lockKey, lockValue).catch(() => {});
  }
}

async function revokeSession(session, reason) {
  await UserLoginInfo.updateOne({ _id: session._id, status: "active" }, {
    $set: { status: "revoked", revokedAt: new Date(), revokeReason: reason },
  });
  const ttl = Math.max(60, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
  try {
    await redis?.set(key(session.sessionId), JSON.stringify({ userId: String(session.userId), status: "revoked" }), "EX", ttl);
  } catch { /* MongoDB status remains authoritative when Redis is unavailable. */ }
}

export async function createNativeSession(user, req) {
  const now = new Date();
  const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || crypto.randomUUID()).trim().slice(0, 128);
  const session = await withUserLock(user._id, async () => {
    await UserLoginInfo.updateMany({ userId: user._id, status: "active", expiresAt: { $lte: now } }, { $set: { status: "expired" } });
    const existing = await UserLoginInfo.find({ userId: user._id, status: "active", expiresAt: { $gt: now } })
      .select("userId sessionId deviceId expiresAt")
      .sort({ loginAt: 1 });
    const sameDevice = existing.filter(item => item.deviceId === deviceId);
    for (const item of sameDevice) await revokeSession(item, "same-device-login");
    const remaining = existing.filter(item => item.deviceId !== deviceId);
    while (remaining.length >= MAX_ACTIVE_SESSIONS) await revokeSession(remaining.shift(), "device-session-limit");

    const issuedAt = new Date();
    const sessionId = crypto.randomUUID();
    const token = jwt.sign({ userId: String(user._id), sessionId, typ: "access" }, getJwtSecret(), { expiresIn: "15m" });
    const refreshToken = crypto.randomBytes(48).toString("base64url");
    const expiresAt = new Date(issuedAt.getTime() + 30 * 86400000);
    const created = await UserLoginInfo.create({
      userId: user._id, sessionId, accessTokenHash: hashToken(token), refreshTokenHash: hashToken(refreshToken), deviceId,
      clientType: "native", deviceType: req.headers["x-device-type"] || "android",
      browser: req.headers["x-device-browser"] || "Learnix Android App", os: req.headers["x-device-os"] || "android",
      ipAddress: clientIpAddress(req), loginAt: issuedAt, tokenGeneratedAt: issuedAt, expiresAt, lastActiveAt: issuedAt, status: "active",
    });
    try { await redis?.set(key(sessionId), JSON.stringify({ userId: String(user._id), status: "active" }), "EX", 30 * 86400); }
    catch { /* MongoDB status remains authoritative when Redis is unavailable. */ }
    return { token, refreshToken, sessionId, deviceId: created.deviceId, expiresIn: 900 };
  });
  return session;
}

export async function refreshNativeSession(refreshToken) {
  const rawToken = String(refreshToken || "").trim();
  if (!rawToken) return null;
  const now = new Date();
  const oldHash = hashToken(rawToken);
  const existing = await UserLoginInfo.findOne({ refreshTokenHash: oldHash, status: "active", expiresAt: { $gt: now } }).select("+refreshTokenHash");
  if (!existing || existing.clientType !== "native") return null;
  if (redis) {
    try {
      const cached = await redis.get(key(existing.sessionId));
      if (!cached) return null;
      const state = JSON.parse(cached);
      if (state.status !== "active" || String(state.userId) !== String(existing.userId)) return null;
    } catch { /* Allow MongoDB session state to cover a temporary Redis outage. */ }
  }

  const nextAccessToken = jwt.sign({ userId: String(existing.userId), sessionId: existing.sessionId, typ: "access" }, getJwtSecret(), { expiresIn: "15m" });
  const nextRefreshToken = crypto.randomBytes(48).toString("base64url");
  const nextExpiry = new Date(Date.now() + 30 * 86400000);
  const updated = await UserLoginInfo.findOneAndUpdate(
    { _id: existing._id, status: "active", refreshTokenHash: oldHash, expiresAt: { $gt: now } },
    { $set: { accessTokenHash: hashToken(nextAccessToken), refreshTokenHash: hashToken(nextRefreshToken), tokenGeneratedAt: now, lastActiveAt: now, expiresAt: nextExpiry } },
    { new: true },
  );
  if (!updated) return null;
  try { await redis?.set(key(updated.sessionId), JSON.stringify({ userId: String(updated.userId), status: "active" }), "EX", 30 * 86400); }
  catch { /* MongoDB remains authoritative when Redis is unavailable. */ }
  return { token: nextAccessToken, refreshToken: nextRefreshToken, sessionId: updated.sessionId, deviceId: updated.deviceId, expiresIn: 900 };
}

export async function revokeNativeSessionByRefreshToken(refreshToken) {
  const rawToken = String(refreshToken || "").trim();
  if (!rawToken) return false;
  const session = await UserLoginInfo.findOneAndUpdate(
    { refreshTokenHash: hashToken(rawToken), clientType: "native", status: "active" },
    { $set: { status: "revoked", revokedAt: new Date(), revokeReason: "user-logout" } },
    { new: true },
  );
  if (!session) return false;
  const ttl = Math.max(60, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
  try { await redis?.set(key(session.sessionId), JSON.stringify({ userId: String(session.userId), status: "revoked" }), "EX", ttl); }
  catch { /* MongoDB status remains authoritative when Redis is unavailable. */ }
  return true;
}

export async function revokeNativeSession(sessionId, userId) {
  const session = await UserLoginInfo.findOneAndUpdate(
    { sessionId, userId, clientType: "native", status: "active" },
    { $set: { status: "revoked", revokedAt: new Date(), revokeReason: "user-logout" } },
    { new: true },
  );
  if (!session) return false;
  const ttl = Math.max(60, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
  try { await redis?.set(key(session.sessionId), JSON.stringify({ userId: String(session.userId), status: "revoked" }), "EX", ttl); }
  catch { /* MongoDB status remains authoritative when Redis is unavailable. */ }
  return true;
}

export async function authenticateRequestToken(token) {
  if (!token) return null;
  let payload;
  try { payload = jwt.verify(token, getJwtSecret()); } catch { return null; }
  if (!payload?.userId || !payload?.sessionId || payload.typ !== "access") return null;
  const now = new Date();
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const session = await UserLoginInfo.findOne({sessionId:payload.sessionId,userId:payload.userId,status:"active",expiresAt:{$gt:now}}).select("+accessTokenHash");
  if (!session) return null;
  if (!(await User.exists({_id:payload.userId}))) return null;
  const native = session.clientType === "native" || /^(native|android|ios)$/i.test(session.deviceType || "");
  const sessionDuration = native ? 30 : 7;
  if (now.getTime() - new Date(session.loginAt).getTime() > sessionDuration*86400000) return null;
  if (session.accessTokenHash && session.accessTokenHash !== hash) return null;
  if (redis) {
    try {
      const raw = await redis.get(key(payload.sessionId));
      if (!raw) return null;
      const state = JSON.parse(raw);
      if (state.status !== "active" || String(state.userId) !== String(payload.userId)) return null;
    } catch {
      // Fall back to MongoDB session status when Redis is temporarily unreachable.
    }
  }
  await UserLoginInfo.updateOne({_id:session._id,status:"active",expiresAt:{$gt:now}},{$set:{lastActiveAt:now}});
  return payload;
}

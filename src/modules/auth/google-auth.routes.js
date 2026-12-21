import { Router } from "express";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import User from "../../models/user/User.js";
import UserLoginInfo from "../../models/user/UserLoginInfo.js";
import redis from "../../config/redis.js";
import { getJwtSecret } from "../../common/utils/auth.helper.js";

const router = Router();
const sessionKey = id => `auth:session:${id}`;
const hash = value => crypto.createHash("sha256").update(value).digest("hex");

async function verifyGoogleCredential(credential) {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!response.ok) throw Object.assign(new Error("Google credential is invalid or expired."), { status: 401 });
  const payload = await response.json();
  const allowedAudiences = [
    process.env.CLIENT_ID,
    process.env.GOOGLE_CLIENT_ID,
    ...(process.env.GOOGLE_ALLOWED_CLIENT_IDS || "").split(","),
  ].map(value => String(value || "").trim()).filter(Boolean);
  if (!allowedAudiences.includes(payload.aud)) {
    throw Object.assign(new Error("Google credential was issued for an OAuth client not allowed by this server."), { status: 401 });
  }
  if (payload.email_verified !== "true" || !payload.email) throw Object.assign(new Error("A verified Google email is required."), { status: 401 });
  return payload;
}

async function createNativeSession(user, req, activityType) {
  const now = new Date();
  const sessionId = crypto.randomUUID();
  const deviceId = String(req.body.deviceId || req.headers["x-device-id"] || crypto.randomUUID()).slice(0, 128);
  const token = jwt.sign({ userId: String(user._id), sessionId, typ: "access" }, getJwtSecret(), { expiresIn: "15m" });
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const tokenHash = hash(token);
  await UserLoginInfo.create({
    userId: user._id, sessionId, accessTokenHash: tokenHash, refreshTokenHash: hash(refreshToken), deviceId,
    clientType: "native", deviceType: req.headers["x-device-type"] || "android",
    browser: "unknown", os: req.headers["x-device-os"] || "android", ipAddress: req.ip || "unknown",
    loginAt: now, tokenGeneratedAt: now, expiresAt, lastActiveAt: now, status: "active",
  });
  await redis?.set(sessionKey(sessionId), JSON.stringify({ userId: String(user._id), status: "active" }), "EX", 30 * 24 * 60 * 60).catch(() => {});
  return { token, refreshToken, sessionId, deviceId, expiresIn: 900, message: activityType === "signup" ? "Account created and logged in securely." : "Logged in successfully with Google." };
}

router.post("/app-google", async (req, res, next) => {
  try {
    const credential = String(req.body?.credential || "").trim();
    if (!credential) return res.status(400).json({ error: "Google credential is required." });
    const profile = await verifyGoogleCredential(credential);
    const email = String(profile.email).trim().toLowerCase();
    let user = await User.findOne({ email });
    let isNewUser = false;

    if (!user) {
      const usn = String(req.body?.usn || "").trim().toUpperCase();
      if (!usn) return res.status(404).json({ error: "ACCOUNT_NOT_FOUND", message: "Enter your registered number or USN to finish signup.", requiresUsn: true, email });
      if (usn.length > 40 || !/^[A-Z0-9/-]+$/.test(usn)) return res.status(400).json({ error: "Enter a valid registered number or USN using letters, numbers, / or -." });
      if (await User.exists({ usn })) return res.status(409).json({ error: "This registered number or USN is already in use. Check the number and try again." });
      try {
        user = await User.create({
          name: String(profile.name || "Learnix User").trim() || "Learnix User", usn, email,
          password: crypto.randomBytes(32).toString("hex"),
          profileimg: String(profile.picture || "").trim() || undefined,
          role: "user", plan: "basic", lastLoginAt: new Date(),
        });
        isNewUser = true;
      } catch (error) {
        if (error?.code !== 11000) throw error;
        user = await User.findOne({ email });
        if (!user) return res.status(409).json({ error: "This registered number or USN is already in use. Check the number and try again." });
      }
    }

    user.role ||= "user";
    user.plan ||= "basic";
    user.lastLoginAt = new Date();
    await user.save();
    const session = await createNativeSession(user, req, isNewUser ? "signup" : "login");
    return res.status(isNewUser ? 201 : 200).json({
      success: true, isNewUser, ...session,
      user: {
        _id: String(user._id), name: user.name, usn: user.usn, email: user.email,
        profileimg: user.profileimg, role: user.role, plan: user.plan,
        balance: user.balance || 0, createdAt: user.createdAt,
      },
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    return next(error);
  }
});

export default router;

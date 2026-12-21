import { Router } from "express";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import User from "../../models/user/User.js";
import Verification from "../../models/user/Verification.js";
import UserLoginInfo from "../../models/user/UserLoginInfo.js";
import redis from "../../config/redis.js";
import { getJwtSecret } from "../../common/utils/auth.helper.js";

const router = Router();
const sessionKey = id => `auth:session:${id}`;
const tokenHash = value => crypto.createHash("sha256").update(value).digest("hex");
const emailAddress = value => String(value || "").trim().toLowerCase();

function publicUser(user) {
  return {
    _id: String(user._id), name: user.name, usn: user.usn, email: user.email,
    profileimg: user.profileimg, role: user.role || "user", plan: user.plan || "basic",
    balance: user.balance || 0, createdAt: user.createdAt,
  };
}

async function createNativeSession(user, req) {
  const now = new Date();
  const sessionId = crypto.randomUUID();
  const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || crypto.randomUUID()).slice(0, 128);
  const token = jwt.sign({ userId: String(user._id), sessionId, typ: "access" }, getJwtSecret(), { expiresIn: "15m" });
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const expiresAt = new Date(now.getTime() + 30 * 86400000);
  await UserLoginInfo.create({
    userId: user._id, sessionId, accessTokenHash: tokenHash(token), refreshTokenHash: tokenHash(refreshToken), deviceId,
    clientType: "native", deviceType: req.headers["x-device-type"] || "android",
    browser: req.headers["x-device-browser"] || "Learnix Android App", os: req.headers["x-device-os"] || "android",
    ipAddress: req.ip || "unknown", loginAt: now, tokenGeneratedAt: now, expiresAt, lastActiveAt: now, status: "active",
  });
  try { await redis?.set(sessionKey(sessionId), JSON.stringify({ userId: String(user._id), status: "active" }), "EX", 30 * 86400); }
  catch { /* MongoDB session state remains authoritative if Redis is unavailable. */ }
  return { token, refreshToken, sessionId, deviceId, expiresIn: 900 };
}

async function sendCode(email, otp) {
  if (!process.env.EMAIL_ID || !process.env.EMAIL_KEY) throw new Error("Email delivery is not configured. Set EMAIL_ID and EMAIL_KEY.");
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_ID, pass: process.env.EMAIL_KEY },
  });
  await transporter.sendMail({
    from: process.env.EMAIL_ID,
    to: email,
    subject: "Your Learnix sign-in code",
    text: `Your Learnix sign-in code is ${otp}. It expires in 30 minutes. Never share this code.`,
    html: `<main style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#172033"><h1 style="color:#0878d1">Learnix sign-in code</h1><p>Use this one-time code to sign in:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px">${otp}</p><p>This code expires in 30 minutes. Never share it.</p></main>`,
  });
}

router.post("/otp/send", async (req, res, next) => {
  try {
    const email = emailAddress(req.body?.email);
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    const user = await User.findOne({ email }).select("_id email");
    if (!user) return res.status(404).json({ error: "No account found with this email." });

    const recent = await Verification.findOne({ email }).sort({ createdAt: -1 }).select("createdAt").lean();
    if (recent && Date.now() - new Date(recent.createdAt).getTime() < 60_000) {
      return res.status(429).json({ error: "Please wait before requesting another code." });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const hashedOtp = await bcrypt.hash(otp, 10);
    await Verification.deleteMany({ email });
    const record = await Verification.create({ email, userId: user._id, otp: hashedOtp, attempts: 0, consumedAt: null });
    try {
      await sendCode(email, otp);
    } catch (error) {
      await Verification.deleteOne({ _id: record._id });
      console.error("[Auth OTP] Code delivery failed:", error?.message || error);
      return res.status(503).json({ error: "Email delivery is temporarily unavailable. Please try again shortly." });
    }
    return res.status(200).json({ message: "OTP sent successfully", expiresIn: 1800 });
  } catch (error) { return next(error); }
});

router.post("/otp/verify", async (req, res, next) => {
  try {
    const email = emailAddress(req.body?.email);
    const otp = String(req.body?.otp || "").trim();
    if (!email || !/^\d{6}$/.test(otp)) return res.status(400).json({ error: "Email and a valid 6-digit OTP are required." });
    const record = await Verification.findOne({ email, consumedAt: null }).sort({ createdAt: -1 });
    if (!record || Date.now() - new Date(record.createdAt).getTime() > 30 * 60_000) return res.status(400).json({ error: "OTP is invalid or expired. Request a new code." });
    if ((record.attempts || 0) >= 5) return res.status(429).json({ error: "Too many attempts. Request a new code." });
    if (!(await bcrypt.compare(otp, record.otp))) {
      await Verification.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
      return res.status(400).json({ error: "Invalid OTP." });
    }
    const user = await User.findOne({ _id: record.userId, email });
    if (!user) return res.status(404).json({ error: "No account found with this email." });
    const otpChallenge = jwt.sign({ typ: "otp-completion", userId: String(user._id), email, verificationId: String(record._id) }, getJwtSecret(), { expiresIn: "5m" });
    return res.json({ success: true, otpChallenge, expiresIn: 300, message: "Email verified. Choose whether to continue or reset your password." });
  } catch (error) { return next(error); }
});

router.post("/otp/complete", async (req, res, next) => {
  try {
    const { otpChallenge, action } = req.body || {};
    if (!otpChallenge || !["login", "reset-password"].includes(action)) return res.status(400).json({ error: "A verified OTP challenge and valid action are required." });
    let challenge;
    try { challenge = jwt.verify(String(otpChallenge), getJwtSecret()); }
    catch { return res.status(401).json({ error: "OTP verification expired. Verify your code again." }); }
    if (challenge.typ !== "otp-completion" || !challenge.userId || !challenge.verificationId) return res.status(401).json({ error: "Invalid OTP verification challenge." });

    let newPassword;
    if (action === "reset-password") {
      newPassword = String(req.body.newPassword || "");
      const confirmPassword = String(req.body.confirmPassword || "");
      if (newPassword.length < 6 || newPassword.length > 128) return res.status(400).json({ error: "Password must contain 6 to 128 characters." });
      if (newPassword !== confirmPassword) return res.status(400).json({ error: "Passwords do not match." });
    }

    const record = await Verification.findOneAndUpdate(
      { _id: challenge.verificationId, userId: challenge.userId, email: challenge.email, consumedAt: null, createdAt: { $gt: new Date(Date.now() - 30 * 60_000) } },
      { $set: { consumedAt: new Date() } }, { new: true },
    );
    if (!record) return res.status(401).json({ error: "OTP verification has expired or was already used." });
    const user = await User.findOne({ _id: challenge.userId, email: challenge.email });
    if (!user) return res.status(404).json({ error: "Account not found." });

    if (action === "reset-password") {
      user.password = await bcrypt.hash(newPassword, 10);
      await user.save();
      const activeSessions = await UserLoginInfo.find({ userId: user._id, status: "active" }).select("sessionId expiresAt");
      await UserLoginInfo.updateMany({ userId: user._id, status: "active" }, { $set: { status: "revoked", revokedAt: new Date(), revokeReason: "password-reset" } });
      await Promise.all(activeSessions.map(async session => {
        const ttl = Math.max(60, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
        try { await redis?.set(sessionKey(session.sessionId), JSON.stringify({ userId: String(user._id), status: "revoked" }), "EX", ttl); } catch {}
      }));
    }

    user.role ||= "user";
    user.plan ||= "basic";
    user.lastLoginAt = new Date();
    await user.save();
    const session = await createNativeSession(user, req);
    return res.json({ success: true, action, message: action === "reset-password" ? "Password reset successfully and you are signed in." : "Logged in successfully.", ...session, user: publicUser(user) });
  } catch (error) { return next(error); }
});

export default router;

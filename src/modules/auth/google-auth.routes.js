import { Router } from "express";
import crypto from "node:crypto";
import User from "../../models/user/User.js";
import { createNativeSession } from "../auth-sessions/auth-sessions.service.js";

const router = Router();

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
    const session = await createNativeSession(user, req);
    return res.status(isNewUser ? 201 : 200).json({
      success: true, isNewUser,
      message: isNewUser ? "Account created and logged in securely." : "Logged in successfully with Google.",
      ...session,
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

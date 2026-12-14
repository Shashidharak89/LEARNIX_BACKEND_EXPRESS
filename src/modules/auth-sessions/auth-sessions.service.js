import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import UserLoginInfo from "../../models/user/UserLoginInfo.js";
import User from "../../models/user/User.js";
import redis from "../../config/redis.js";
import { getJwtSecret } from "../../common/utils/auth.helper.js";

const key = id => `auth:session:${id}`;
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

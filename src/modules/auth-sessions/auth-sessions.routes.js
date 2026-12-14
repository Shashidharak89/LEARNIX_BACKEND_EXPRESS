import { Router } from "express";
import mongoose from "mongoose";
import UserLoginInfo from "../../models/user/UserLoginInfo.js";
import redis from "../../config/redis.js";
import { authenticateRequestToken } from "./auth-sessions.service.js";
import { asyncHandler } from "../../common/utils/asyncHandler.js";
import { ApiError } from "../../common/utils/apiError.js";

const router = Router();
const MAX_ACTIVE_SESSIONS = 5;
const sessionKey = id => `auth:session:${id}`;
async function current(req) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const payload = await authenticateRequestToken(token);
  if (!payload || !mongoose.Types.ObjectId.isValid(payload.userId)) throw new ApiError(401,"Please sign in again to manage sessions.");
  return payload;
}
router.get("/", asyncHandler(async (req,res) => {
  const auth = await current(req);
  const sessions = await UserLoginInfo.find({userId:auth.userId,status:"active",expiresAt:{$gt:new Date()}})
    .select("sessionId deviceId deviceType clientType browser os ipAddress loginAt tokenGeneratedAt expiresAt lastActiveAt")
    .sort({loginAt:-1}).lean();
  const valid = [];
  for (const item of sessions) {
    let activeInRedis = true;
    if (redis) {
      try {
        const raw = await redis.get(sessionKey(item.sessionId));
        if (!raw) activeInRedis = false;
        else {
          const state = JSON.parse(raw);
          activeInRedis = state.status === "active" && String(state.userId) === String(auth.userId);
        }
      } catch {
        // MongoDB status and expiry remain authoritative if Redis is unavailable.
      }
    }
    if (activeInRedis) valid.push({...item,isCurrent:item.sessionId === auth.sessionId});
  }
  res.set("Cache-Control","private, no-store").json({sessions:valid,activeCount:valid.length,maxActiveSessions:MAX_ACTIVE_SESSIONS,maxSessions:MAX_ACTIVE_SESSIONS});
}));
router.delete("/:sessionId", asyncHandler(async (req,res) => {
  const auth = await current(req);
  const item = await UserLoginInfo.findOneAndUpdate({sessionId:req.params.sessionId,userId:auth.userId,status:"active"},
    {$set:{status:"revoked",revokedAt:new Date(),revokeReason:"user-logout"}},{new:true});
  if (!item) throw new ApiError(404,"This login session was already removed.");
  const ttl = Math.max(60,Math.ceil((new Date(item.expiresAt).getTime()-Date.now())/1000));
  try { await redis?.set(sessionKey(item.sessionId),JSON.stringify({userId:String(item.userId),status:"revoked"}),"EX",ttl); }
  catch { /* The MongoDB status update still revokes the session. */ }
  res.json({success:true,currentSession:item.sessionId === auth.sessionId,sessionId:item.sessionId});
}));
export default router;

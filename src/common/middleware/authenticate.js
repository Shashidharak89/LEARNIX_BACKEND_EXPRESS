import { ApiError } from "../utils/apiError.js";
import {
  extractTokenFromHeader,
} from "../utils/auth.helper.js";
import User from "../../models/user/User.js";
import { authenticateRequestToken } from "../../modules/auth-sessions/auth-sessions.service.js";
import { trackSuccessfulAuthenticatedResponse } from "../services/activity-tracking.service.js";

/**
 * Authentication middleware that verifies JWT token from Authorization header
 * and attaches the authenticated user document to req.user.
 * Also updates the user's last login time in the database every time authentication succeeds.
 */
export async function authenticate(req, res, next) {
  const token = extractTokenFromHeader(req);

  if (!token) {
    return next(
      new ApiError(
        401,
        "Authorization token missing. Please provide a Bearer token in the Authorization header."
      )
    );
  }

  try {
    const session = await authenticateRequestToken(token);
    if (!session) {
      return next(new ApiError(401, "Your session has expired or was signed out. Please sign in again."));
    }
    const user = await User.findById(session.userId).select("-password").lean();

    if (!user) {
      return next(new ApiError(401, "Authentication failed"));
    }

    const now = new Date();

    // Update last login timestamp in the database whenever user is authenticated
    try {
      if (user._id) {
        await User.findByIdAndUpdate(user._id, {
          $set: {
            lastLoginAt: now,
          },
        });
        user.lastLoginAt = now;
      }
    } catch (updateErr) {
      console.warn("Failed to update last login time in authenticate middleware:", updateErr?.message || updateErr);
    }

    // Attach authenticated user to request
    req.user = user;
    req.token = token;
    return trackSuccessfulAuthenticatedResponse(req, res, next);
  } catch (err) {
    return next(new ApiError(500, "Internal server error during authentication"));
  }
}

/**
 * Optional auth for catalog endpoints: treat an absent or empty Bearer token as
 * a guest, while still validating any token that was actually supplied.
 */
export function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || "";
  const normalized = typeof authHeader === "string" ? authHeader.trim() : "";
  const bearerMatch = normalized.match(/^Bearer(?:\s+(.*))?$/i);
  const token = bearerMatch ? (bearerMatch[1] || "").trim() : normalized;
  return token ? authenticate(req, res, next) : next();
}

// Aliases for middleware naming convenience
export const verifyToken = authenticate;
export const verifyTokenMiddleware = authenticate;


import mongoose from "mongoose";
import { getUserFromToken } from "../../../common/utils/auth.helper.js";
import { ApiError } from "../../../common/utils/apiError.js";
import { User, Subject, Topic, Update } from "../../../models/index.js";

function escapeRegex(text = "") {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

export class PublicUserService {
  /**
   * Verifies JWT token and returns user payload & user document.
   * Also updates user's last login timestamp.
   * @param {string} token
   */
  static async verifyUserToken(token) {
    if (!token) {
      throw new ApiError(400, "Token is required for verification");
    }

    const { user, decoded, error, statusCode } = await getUserFromToken(token);

    if (error || !user) {
      throw new ApiError(statusCode || 401, error || "Invalid or expired token");
    }

    const now = new Date();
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
      console.warn("Failed to update last login time in verifyUserToken:", updateErr?.message || updateErr);
    }

    return {
      valid: true,
      user,
      decoded,
    };
  }

  /**
   * Retrieves public profile for a user by id or USN, including counts of their public subjects and topics.
   * @param {string} identifier - User ID (ObjectId) or USN
   */
  static async getPublicProfile(identifier) {
    if (!identifier) {
      throw new ApiError(400, "User identifier is required");
    }

    const trimmed = String(identifier).trim();
    let user = null;

    if (mongoose.Types.ObjectId.isValid(trimmed)) {
      user = await User.findById(trimmed)
        .select("_id name usn profileimg createdAt")
        .lean();
    }

    if (!user) {
      user = await User.findOne({
        usn: new RegExp(`^${escapeRegex(trimmed)}$`, "i"),
      })
        .select("_id name usn profileimg createdAt")
        .lean();
    }

    if (!user) {
      throw new ApiError(404, "User profile not found");
    }

    const visibilityCondition = {
      $or: [{ visibility: "public" }, { visibility: { $exists: false } }],
    };

    const [totalSubjects, totalTopics, totalUpdates] = await Promise.all([
      Subject.countDocuments({
        userId: user._id,
        ...visibilityCondition,
      }),
      Topic.countDocuments({
        userId: user._id,
        ...visibilityCondition,
      }),
      Update.countDocuments({
        userId: user._id,
        ...visibilityCondition,
      }),
    ]);

    return {
      _id: user._id,
      name: user.name,
      usn: user.usn,
      profileimg:
        user.profileimg ||
        "https://res.cloudinary.com/dihocserl/image/upload/v1758109403/profile-blue-icon_w3vbnt.webp",
      createdAt: user.createdAt,
      totalSubjects,
      totalTopics,
      totalUpdates,
    };
  }
}

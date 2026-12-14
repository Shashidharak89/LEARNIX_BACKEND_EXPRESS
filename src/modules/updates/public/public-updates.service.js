import mongoose from "mongoose";
import Update from "../../../models/updates/Update.js";
import Interaction from "../../../models/updates/UpdatesInteraction.js";
import User from "../../../models/user/User.js";
import { ApiError } from "../../../common/utils/apiError.js";
import { getUserFromToken } from "../../../common/utils/auth.helper.js";

function escapeRegex(text = "") {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanKeyword(text = "") {
  if (!text || typeof text !== "string") return "";
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^["']+|["']+$/g, "").trim();
  if (cleaned === "null" || cleaned === "undefined") return "";
  return cleaned;
}

export class PublicUpdatesService {
  /**
   * Fetch public updates with pagination, sorting (latest first), and optional keyword search.
   */
  static async getUpdates({ page = 1, size = 10, keyword = "", userId = null }) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
    const skip = (pageNum - 1) * limit;

    // Public visibility conditions
    const visibilityConditions = [
      { visibility: { $in: ["public", "unlisted"] } },
      { visibility: { $exists: false } },
    ];
    if (userId) visibilityConditions.push({ visibility: "private", userId });
    let filter = { $or: visibilityConditions };

    const trimmedKeyword = cleanKeyword(keyword);
    if (trimmedKeyword) {
      const regex = new RegExp(escapeRegex(trimmedKeyword), "i");

      const matchedUsers = await User.find(
        { $or: [{ name: regex }, { usn: regex }] },
        { _id: 1 }
      ).lean();
      const matchedUserIds = matchedUsers.map((u) => u._id);

      const searchConditions = [
        { title: regex },
        { content: regex },
        { links: { $elemMatch: { $regex: regex } } },
        { "files.name": regex },
      ];

      if (matchedUserIds.length > 0) {
        searchConditions.push({ userId: { $in: matchedUserIds } });
      }

      filter = { $and: [filter, { $or: searchConditions }] };
    }

    const [total, updates] = await Promise.all([
      Update.countDocuments(filter),
      Update.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const userIds = updates.map((u) => u.userId).filter(Boolean);
    const users = await User.find(
      { _id: { $in: userIds } },
      { name: 1, usn: 1, profileimg: 1 }
    ).lean();

    const userMap = new Map();
    users.forEach((u) => userMap.set(u._id.toString(), u));

    const counts = await Interaction.find({ update_id: { $in: updates.map(u => u._id) } }).lean();
    const views = new Map(counts.map(row => [String(row.update_id), row.views]));
    const enrichedUpdates = updates.map((u) => {
      const user = u.userId ? userMap.get(u.userId.toString()) : null;
      return {
        _id: u._id,
        views: views.get(String(u._id)) ?? 0,
        title: u.title,
        content: u.content || "",
        links: u.links || [],
        files: userId ? (u.files || []) : (u.files || []).map(file => ({ name: file.name || "Attachment", type: file.type || "file" })),
        userId: u.userId,
        visibility: u.visibility || "public",
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        author: {
          name: user?.name || null,
          usn: user?.usn || null,
          profileimg: user?.profileimg || null,
        },
      };
    });

    return {
      updates: enrichedUpdates,
      pagination: {
        total,
        page: pageNum,
        size: limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Fetch a single public, unlisted, or private (authorized uploader) update by ID.
   */
  static async getUpdateById(id, token = null) {

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid update ID");
    }

    const update = await Update.findById(id).lean();

    if (!update) {
      throw new ApiError(404, "Update not found");
    }

    let user = null;
    if (token) {
      const resolved = await getUserFromToken(token);
      if (!resolved.error) user = resolved.user;
    }
    if (update.visibility === "private" && !user) throw new ApiError(401, "Sign in to view this update.");

    if (update.visibility === "private" && String(user._id) !== String(update.userId)) {
      // It is private: user must be authenticated and must be the uploader
      throw new ApiError(403, "Access denied. Only the author can view this private update.");
    }

    let author = null;
    if (update.userId) {
      const user = await User.findById(update.userId, {
        name: 1,
        usn: 1,
        profileimg: 1,
      }).lean();
      if (user) {
        author = {
          name: user.name,
          usn: user.usn,
          profileimg: user.profileimg,
        };
      }
    }

    const interaction = await Interaction.findOneAndUpdate({ update_id: update._id }, { $inc: { views: 1 } }, { upsert: true, new: true }).lean();
    return {
      views: interaction.views,
      _id: update._id,
      title: update.title,
      content: update.content || "",
      links: update.links || [],
      files: user ? (update.files || []) : (update.files || []).map(file => ({ name: file.name || "Attachment", type: file.type || "file" })),
      userId: update.userId,
      visibility: update.visibility || "public",
      createdAt: update.createdAt,
      updatedAt: update.updatedAt,
      author,
    };
  }
}


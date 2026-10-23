import mongoose from "mongoose";
import User from "../../../../models/user/User.js";
import Update from "../../../../models/updates/Update.js";
import Topic from "../../../../models/resources/Topic.js";
import Subject from "../../../../models/resources/Subject.js";
import { ApiError } from "../../../../common/utils/apiError.js";

function escapeRegex(text = "") {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

function cleanKeyword(text = "") {
  if (!text || typeof text !== "string") return "";
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^["']+|["']+$/g, "").trim();
  if (cleaned === "null" || cleaned === "undefined") return "";
  return cleaned;
}

export class UserProfileService {
  /**
   * Helper to resolve User document by ID or USN.
   */
  static async resolveUser(identifier) {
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

    return user;
  }

  /**
   * Fetch paginated public updates created by a specific user.
   * Only public updates are returned.
   */
  static async getUserUpdates(identifier, { page = 1, size = 10, search = "", keyword = "" }) {
    const user = await this.resolveUser(identifier);

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
    const skip = (pageNum - 1) * limit;

    // Filter by user and public visibility
    const filter = {
      userId: user._id,
      $or: [{ visibility: "public" }, { visibility: { $exists: false } }],
    };

    const queryText = cleanKeyword(search || keyword);
    if (queryText) {
      const regex = new RegExp(escapeRegex(queryText), "i");
      filter.$and = [
        {
          $or: [{ title: regex }, { content: regex }],
        },
      ];
    }

    const [total, updates] = await Promise.all([
      Update.countDocuments(filter),
      Update.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const formattedUpdates = updates.map((u) => ({
      _id: u._id,
      title: u.title,
      content: u.content,
      links: u.links || [],
      files: u.files || [],
      userId: u.userId,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      visibility: u.visibility || "public",
      name: user.name,
      usn: user.usn,
      profileUrl: user.profileimg,
      author: {
        name: user.name,
        usn: user.usn,
        profileimg: user.profileimg,
      },
    }));

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      updates: formattedUpdates,
      pagination: {
        total,
        page: pageNum,
        size: limit,
        totalPages,
        hasNext: pageNum < totalPages,
        hasPrevious: pageNum > 1,
      },
    };
  }

  /**
   * Fetch paginated public resources (topics) created by a specific user.
   * Only public resources are returned.
   */
  static async getUserResources(identifier, { page = 1, size = 10, search = "", keyword = "" }) {
    const user = await this.resolveUser(identifier);

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
    const skip = (pageNum - 1) * limit;

    // Filter by user and public visibility
    const filter = {
      userId: user._id,
      $or: [
        { visibility: "public" },
        { visibility: { $exists: false } },
        { public: true },
      ],
    };

    const queryText = cleanKeyword(search || keyword);
    if (queryText) {
      const regex = new RegExp(escapeRegex(queryText), "i");
      filter.$and = [
        {
          $or: [{ topic: regex }, { content: regex }],
        },
      ];
    }

    const [total, topics] = await Promise.all([
      Topic.countDocuments(filter),
      Topic.find(filter)
        .sort({ timestamp: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("subjectId", "subject visibility")
        .lean(),
    ]);

    const formattedResources = topics.map((t) => ({
      _id: t._id,
      topic: t.topic,
      content: t.content || "",
      images: (t.images || []).slice(0, 2),
      downloadlink: t.downloadlink || "",
      timestamp: t.timestamp,
      subject: t.subjectId?.subject || "General",
      subjectId: t.subjectId?._id || t.subjectId || "",
      userName: user.name,
      usn: user.usn,
      profileimg: user.profileimg,
      userId: user._id,
      visibility: t.visibility || "public",
      author: {
        name: user.name,
        usn: user.usn,
        profileimg: user.profileimg,
      },
    }));

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      resources: formattedResources,
      pagination: {
        total,
        page: pageNum,
        size: limit,
        totalPages,
        hasNext: pageNum < totalPages,
        hasPrevious: pageNum > 1,
      },
    };
  }
}

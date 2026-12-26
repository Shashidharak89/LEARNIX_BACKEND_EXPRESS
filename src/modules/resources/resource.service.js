import mongoose from "mongoose";
import Topic from "../../models/resources/Topic.js";
import Subject from "../../models/resources/Subject.js";
import User from "../../models/user/User.js";
import { ApiError } from "../../common/utils/apiError.js";

function escapeRegex(text = "") {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanKeyword(text = "") {
  if (!text || typeof text !== "string") return "";
  let cleaned = text.trim();
  // Strip enclosing quotes like "" or '' or \"\"
  cleaned = cleaned.replace(/^["']+|["']+$/g, "").trim();
  if (cleaned === "null" || cleaned === "undefined") return "";
  return cleaned;
}

export class ResourceService {
  /**
   * Fetch public resources (works) with pagination, latest sorting, and optional keyword search.
   * Limits returned images to a maximum of 2.
   */
  static async getResources({ page = 1, size = 10, keyword = "" }) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    // Cap max pagination size to 100 records
    const limit = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
    const skip = (pageNum - 1) * limit;

    // Public visibility conditions
    const visibilityCondition = {
      $or: [
        { visibility: "public" },
        { visibility: { $exists: false } },
        { public: true },
      ],
    };

    let filter = visibilityCondition;

    const trimmedKeyword = cleanKeyword(keyword);
    if (trimmedKeyword) {
      const regex = new RegExp(escapeRegex(trimmedKeyword), "i");

      // Find matching subjects
      const matchedSubjects = await Subject.find(
        { subject: regex },
        { _id: 1 }
      ).lean();
      const matchedSubjectIds = matchedSubjects.map((s) => s._id);

      // Find matching users (name or USN)
      const matchedUsers = await User.find(
        { $or: [{ name: regex }, { usn: regex }] },
        { _id: 1 }
      ).lean();
      const matchedUserIds = matchedUsers.map((u) => u._id);

      const searchConditions = [
        { topic: regex },
        { content: regex },
      ];

      if (matchedSubjectIds.length > 0) {
        searchConditions.push({ subjectId: { $in: matchedSubjectIds } });
      }

      if (matchedUserIds.length > 0) {
        searchConditions.push({ userId: { $in: matchedUserIds } });
      }

      filter = {
        $and: [visibilityCondition, { $or: searchConditions }],
      };
    }

    const [total, topics] = await Promise.all([
      Topic.countDocuments(filter),
      Topic.find(filter)
        .sort({ timestamp: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    // Batch fetch associated Subjects and Users
    const subjectIds = topics.map((t) => t.subjectId).filter(Boolean);
    const userIds = topics.map((t) => t.userId).filter(Boolean);

    const [subjects, users] = await Promise.all([
      Subject.find({ _id: { $in: subjectIds } }, { subject: 1, userId: 1 }).lean(),
      User.find({ _id: { $in: userIds } }, { name: 1, usn: 1, profileimg: 1 }).lean(),
    ]);

    const subjectMap = new Map();
    subjects.forEach((s) => subjectMap.set(s._id.toString(), s));

    const userMap = new Map();
    users.forEach((u) => userMap.set(u._id.toString(), u));

    // Enrich resource documents with subject and user details, and slice images to max 2
    const enrichedResources = topics.map((item) => {
      const subject = item.subjectId ? subjectMap.get(item.subjectId.toString()) : null;
      // Fallback: If user is not directly on topic, check subject's userId
      const effectiveUserId = item.userId || subject?.userId;
      const user = effectiveUserId ? userMap.get(effectiveUserId.toString()) : null;

      // Restrict images to max 2 items
      const rawImages = Array.isArray(item.images) ? item.images : [];
      const slicedImages = rawImages.slice(0, 2);

      return {
        _id: item._id,
        topic: typeof item.topic === "string" ? item.topic : "",
        content: typeof item.content === "string" ? item.content : "",
        images: slicedImages,
        totalImages: rawImages.length,
        downloadlink: item.downloadlink || "",
        visibility: item.visibility || "public",
        timestamp: item.timestamp instanceof Date ? item.timestamp.toISOString() : (item.timestamp || ""),
        subjectId: subject?._id?.toString() || item.subjectId?.toString() || "",
        subject: typeof subject?.subject === "string" ? subject.subject : "",
        userId: effectiveUserId?.toString() || "",
        author: {
          name: user?.name || null,
          usn: user?.usn || null,
          profileimg: user?.profileimg || null,
        },
      };
    });

    return {
      resources: enrichedResources,
      pagination: {
        total,
        page: pageNum,
        size: limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Fetch a single resource by ID with full details (and images capped at 2 for preview if needed, or all).
   */
  static async getResourceById(id) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid resource ID");
    }

    const topic = await Topic.findById(id).lean();

    if (!topic) {
      throw new ApiError(404, "Resource not found");
    }

    const isAllowed =
      topic.visibility === "public" ||
      topic.visibility === "unlisted" ||
      topic.public === true ||
      !topic.visibility;

    if (!isAllowed) {
      throw new ApiError(404, "Resource not found or is private");
    }

    const [subject, user] = await Promise.all([
      topic.subjectId ? Subject.findById(topic.subjectId, { subject: 1, userId: 1 }).lean() : null,
      topic.userId ? User.findById(topic.userId, { name: 1, usn: 1, profileimg: 1 }).lean() : null,
    ]);

    const rawImages = Array.isArray(topic.images) ? topic.images : [];

    const fullTopic = {
      _id: topic._id.toString(),
      topic: topic.topic,
      content: topic.content || "",
      images: rawImages,
      visibility: topic.visibility || "public",
      downloadlink: topic.downloadlink || "",
      timestamp: topic.timestamp,
    };

    const fullUser = {
      _id: user?._id?.toString() || topic.userId?.toString() || "",
      name: user?.name || "Unknown",
      usn: user?.usn || "",
      profileimg: user?.profileimg || "",
    };

    const fullSubject = {
      _id: subject?._id?.toString() || topic.subjectId?.toString() || "",
      subject: subject?.subject || "",
      visibility: subject?.visibility || "public",
    };

    return {
      viewer: null,
      user: fullUser,
      subject: fullSubject,
      topic: fullTopic,
      _id: topic._id,
      images: rawImages,
      totalImages: rawImages.length,
      downloadlink: topic.downloadlink || "",
      visibility: topic.visibility || "public",
      timestamp: topic.timestamp,
      subjectId: topic.subjectId || null,
      author: {
        name: user?.name || null,
        usn: user?.usn || null,
        profileimg: user?.profileimg || null,
      },
    };
  }

  /**
   * Fetch latest modified/created subject names with pagination (default 10 per page).
   */
  static async getRecentSubjects({ page = 1, size = 10 }) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
    const skip = (pageNum - 1) * limit;

    const visibilityCondition = {
      $or: [
        { visibility: "public" },
        { visibility: { $exists: false } },
      ],
    };

    const [totalSubjects, subjectDocs] = await Promise.all([
      Subject.countDocuments(visibilityCondition),
      Subject.find(visibilityCondition)
        .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    let subjects = subjectDocs.map((s) => ({
      _id: s._id.toString(),
      subject: s.subject,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt || s.createdAt,
    }));

    let total = totalSubjects;

    // Fallback: If Subject collection returned 0 results, retrieve latest subjects referenced in Topics
    if (subjects.length === 0) {
      const recentTopics = await Topic.find(visibilityCondition, { subjectId: 1, topic: 1 })
        .sort({ timestamp: -1, _id: -1 })
        .skip(skip)
        .limit(limit * 2)
        .lean();

      const topicSubjectIds = recentTopics.map((t) => t.subjectId).filter(Boolean);
      if (topicSubjectIds.length > 0) {
        const fallbackSubjects = await Subject.find(
          { _id: { $in: topicSubjectIds } },
          { subject: 1, createdAt: 1, updatedAt: 1 }
        ).lean();

        subjects = fallbackSubjects.map((s) => ({
          _id: s._id.toString(),
          subject: s.subject,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt || s.createdAt,
        }));
        total = subjects.length;
      }
    }

    const subjectNames = Array.from(
      new Set(subjects.map((s) => s.subject).filter((s) => Boolean(s) && typeof s === "string" && s.trim().length > 0))
    );

    return {
      subjects,
      subjectNames,
      pagination: {
        total,
        page: pageNum,
        size: limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: pageNum * limit < total,
      },
    };
  }
}


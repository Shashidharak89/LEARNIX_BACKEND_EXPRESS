import SMFiles from "../../../../models/study-materials/SMFiles.js";
import { ApiError } from "../../../../common/utils/apiError.js";

export class SMFilesService {
  static async getAllFiles({ page = 1, limit = 20 }) {
    const p = Math.max(1, parseInt(page) || 1);
    const l = Math.max(1, parseInt(limit) || 20);
    const skip = (p - 1) * l;

    const [records, total] = await Promise.all([
      SMFiles.find({})
        .populate({
          path: "sub",
          populate: [
            { path: "course" },
            { path: "sem" },
            { path: "batch" },
            { path: "college", populate: { path: "university" } },
          ],
        })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(l)
        .lean(),
      SMFiles.countDocuments({}),
    ]);

    return {
      success: true,
      pagination: {
        total,
        page: p,
        limit: l,
        totalPages: Math.ceil(total / l),
      },
      data: records,
    };
  }

  static async getFilesBySubject({ subjectId, page = 1, limit = 20, type = "default" }) {
    if (!subjectId) {
      throw new ApiError(400, "subjectId query parameter is required");
    }

    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.max(1, parseInt(limit, 10) || 20);
    const skip = (p - 1) * l;

    const normalizedType = String(type || "default").toLowerCase().trim();

    let query = { sub: subjectId };
    if (normalizedType === "external") {
      query.type = "external";
    } else if (normalizedType === "all") {
      // all files
    } else {
      // default: regular files
      query.$or = [{ type: "default" }, { type: { $exists: false } }, { type: null }];
    }

    const defaultQuery = {
      sub: subjectId,
      $or: [{ type: "default" }, { type: { $exists: false } }, { type: null }],
    };
    const externalQuery = {
      sub: subjectId,
      type: "external",
    };

    const [records, total, defaultCount, externalCount] = await Promise.all([
      SMFiles.find(query).sort({ createdAt: 1 }).skip(skip).limit(l).lean(),
      SMFiles.countDocuments(query),
      SMFiles.countDocuments(defaultQuery),
      SMFiles.countDocuments(externalQuery),
    ]);

    const totalPages = Math.ceil(total / l);

    return {
      success: true,
      pagination: {
        total,
        page: p,
        limit: l,
        totalPages,
        hasMore: p < totalPages,
      },
      data: records,
      defaultCount,
      externalCount,
    };
  }
}


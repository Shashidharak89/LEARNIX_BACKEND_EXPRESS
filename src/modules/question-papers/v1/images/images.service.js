import mongoose from "mongoose";
import QPImages from "../../../../models/question-papers/QPImages.js";
import QPSubjects from "../../../../models/question-papers/QPSubjects.js";
import QPColleges from "../../../../models/question-papers/QPColleges.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class QPImagesService {
  static async getImages({
    subjectId,
    subjectName,
    universityId,
    collegeId,
    batchId,
    examTypeId,
    courseId,
    semesterId,
    page = 1,
    limit = 20,
  }) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (p - 1) * l;
    const filters = { subjectId, universityId, collegeId, batchId, examTypeId, courseId, semesterId };

    for (const [name, value] of Object.entries(filters)) {
      if (value && !mongoose.isValidObjectId(value)) {
        const error = new Error(`Invalid ${name}.`);
        error.statusCode = 400;
        throw error;
      }
    }

    const query = {};
    if (collegeId) query.college = collegeId;
    if (batchId) query.batch = batchId;
    if (examTypeId) query.examtype = examTypeId;

    if (universityId) {
      const colleges = await QPColleges.find({ university: universityId }).select("_id").lean();
      const collegeIds = colleges.map(({ _id }) => _id);
      if (!collegeIds.length || (collegeId && !collegeIds.some((id) => id.toString() === collegeId))) {
        return { success: true, pagination: { total: 0, page: p, limit: l, totalPages: 1 }, data: [] };
      }
      if (!collegeId) query.college = { $in: collegeIds };
    }

    if (subjectId || subjectName || courseId || semesterId) {
      const subjectQuery = {};
      if (subjectId) subjectQuery._id = subjectId;
      if (subjectName) subjectQuery.name = new RegExp(`^${escapeRegex(subjectName.trim())}$`, "i");
      if (collegeId) subjectQuery.college = collegeId;
      if (courseId) subjectQuery.course = courseId;
      if (semesterId) subjectQuery.semester = semesterId;
      if (universityId && !collegeId) {
        const colleges = await QPColleges.find({ university: universityId }).select("_id").lean();
        subjectQuery.college = { $in: colleges.map(({ _id }) => _id) };
      }

      const validSubjects = await QPSubjects.find(subjectQuery).select("_id").lean();
      const validSubjectIds = validSubjects.map(({ _id }) => _id);
      if (!validSubjectIds.length) {
        return { success: true, pagination: { total: 0, page: p, limit: l, totalPages: 1 }, data: [] };
      }
      query.subject = { $in: validSubjectIds };
    }

    const [records, total] = await Promise.all([
      QPImages.find(query)
        .populate({ path: "subject", populate: [{ path: "course" }, { path: "semester" }] })
        .populate("batch")
        .populate("examtype")
        .populate({ path: "college", populate: { path: "university" } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(l)
        .lean(),
      QPImages.countDocuments(query),
    ]);

    return {
      success: true,
      pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) || 1 },
      data: records,
    };
  }
}

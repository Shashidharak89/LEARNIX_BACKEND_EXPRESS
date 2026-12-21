import mongoose from "mongoose";
import {
  SMBatch,
  SMCollege,
  SMCourse,
  SMFiles,
  SMSemester,
  SMSubject,
  SMUniversity,
} from "../../../../models/index.js";
import { ApiError } from "../../../../common/utils/apiError.js";

const idOf = value => value?._id?.toString?.() || value?.toString?.() || "";
const record = (type, value) => {
  if (!value) return null;
  let name = value.name || "";
  if (type === "semester") name = `Semester ${value.sem}`;
  if (type === "batch") name = `Batch ${value.startyear}-${value.endyear}`;
  return { id: idOf(value), type, name };
};

const subjectPopulate = [
  { path: "college", populate: { path: "university" } },
  { path: "course" },
  { path: "sem" },
  { path: "batch" },
];

function subjectPath(subject) {
  return [
    record("university", subject?.college?.university),
    record("college", subject?.college),
    record("course", subject?.course),
    record("semester", subject?.sem),
    record("batch", subject?.batch),
    record("subject", subject),
  ].filter(Boolean);
}

function fileRecord(file) {
  return {
    id: idOf(file),
    type: "file",
    name: file.name || file.fileurl?.split("/").pop()?.split("?")[0] || "Study material",
    fileurl: file.fileurl,
    sourceType: file.type || "default",
  };
}

function withAncestors(path, item) {
  return { success: true, item, itemType: item.type, ancestors: path };
}

export class SMShareService {
  static async resolve(query) {
    const ids = Object.fromEntries(
      ["university", "college", "course", "semester", "batch", "subject", "file"].map(key => [key, String(query[key] || "").trim()]),
    );
    const selected = Object.entries(ids).filter(([, id]) => id);
    if (!selected.length) throw new ApiError(400, "A shared folder or file ID is required.");
    for (const [key, id] of selected) {
      if (!mongoose.isValidObjectId(id)) throw new ApiError(400, `Invalid ${key} ID.`);
    }

    if (ids.file) {
      const file = await SMFiles.findById(ids.file).populate({ path: "sub", populate: subjectPopulate }).lean();
      if (!file?.sub) throw new ApiError(404, "Shared file not found.");
      return { ...withAncestors(subjectPath(file.sub), fileRecord(file)), children: [] };
    }

    let item;
    let ancestors = [];
    let children = [];
    if (ids.subject) {
      item = await SMSubject.findById(ids.subject).populate(subjectPopulate).lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      const path = subjectPath(item);
      ancestors = path.slice(0, -1);
      item = record("subject", item);
      const files = await SMFiles.find({ sub: ids.subject }).sort({ createdAt: 1 }).lean();
      children = files.map(fileRecord);
    } else if (ids.batch) {
      item = await SMBatch.findById(ids.batch).lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      const match = await SMSubject.findOne({ batch: ids.batch, ...(ids.college ? { college: ids.college } : {}), ...(ids.course ? { course: ids.course } : {}), ...(ids.semester ? { sem: ids.semester } : {}) }).populate(subjectPopulate).lean();
      ancestors = match ? subjectPath(match).slice(0, 4) : [];
      item = record("batch", item);
      const subjects = await SMSubject.find({ batch: ids.batch, ...(ids.college ? { college: ids.college } : {}), ...(ids.course ? { course: ids.course } : {}), ...(ids.semester ? { sem: ids.semester } : {}) }).sort({ name: 1 }).lean();
      children = subjects.map(value => record("subject", value));
    } else if (ids.semester) {
      item = await SMSemester.findById(ids.semester).lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      const filter = { sem: ids.semester, ...(ids.college ? { college: ids.college } : {}), ...(ids.course ? { course: ids.course } : {}) };
      const match = await SMSubject.findOne(filter).populate(subjectPopulate).lean();
      ancestors = match ? subjectPath(match).slice(0, 3) : [];
      item = record("semester", item);
      const batches = await SMSubject.distinct("batch", filter);
      const records = await SMBatch.find({ _id: { $in: batches } }).sort({ startyear: 1 }).lean();
      children = records.map(value => record("batch", value));
    } else if (ids.course) {
      item = await SMCourse.findById(ids.course).lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      const filter = { course: ids.course, ...(ids.college ? { college: ids.college } : {}) };
      const match = await SMSubject.findOne(filter).populate(subjectPopulate).lean();
      ancestors = match ? subjectPath(match).slice(0, 2) : [];
      item = record("course", item);
      const semesters = await SMSubject.distinct("sem", filter);
      const records = await SMSemester.find({ _id: { $in: semesters } }).sort({ sem: 1 }).lean();
      children = records.map(value => record("semester", value));
    } else if (ids.college) {
      item = await SMCollege.findById(ids.college).populate("university").lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      ancestors = [record("university", item.university)].filter(Boolean);
      item = record("college", item);
      const courses = await SMSubject.distinct("course", { college: ids.college });
      const records = await SMCourse.find({ _id: { $in: courses } }).sort({ name: 1 }).lean();
      children = records.map(value => record("course", value));
    } else {
      item = await SMUniversity.findById(ids.university).lean();
      if (!item) throw new ApiError(404, "Shared folder not found.");
      item = record("university", item);
      const records = await SMCollege.find({ university: ids.university }).sort({ name: 1 }).lean();
      children = records.map(value => record("college", value));
    }

    return { ...withAncestors(ancestors, item), children };
  }
}

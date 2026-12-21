import { asyncHandler } from "../../../../common/utils/asyncHandler.js";
import { SMShareService } from "./share.service.js";

// GET /api/sm/v1/share?file=<id> (or university/college/course/semester/batch/subject)
export const getSharedStudyMaterial = asyncHandler(async (req, res) => {
  const result = await SMShareService.resolve(req.query);
  return res.status(200).json(result);
});

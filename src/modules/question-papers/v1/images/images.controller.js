import { asyncHandler } from "../../../../common/utils/asyncHandler.js";
import { QPImagesService } from "./images.service.js";

/**
 * GET /api/qp/v1/images
 */
export const getImages = asyncHandler(async (req, res) => {
  const {
    subjectId,
    subjectName,
    universityId,
    collegeId,
    batchId,
    examTypeId,
    courseId,
    semesterId,
    page,
    limit,
  } = req.query;

  const result = await QPImagesService.getImages({
    subjectId,
    subjectName,
    universityId,
    collegeId,
    batchId,
    examTypeId,
    courseId,
    semesterId,
    page,
    limit,
  });

  if (!req.user) result.data = result.data.map(({ imageUrls, visitLink, ...record }) => ({ ...record, pageCount: imageUrls?.length || 0 }));

  return res.status(200).json(result);
});

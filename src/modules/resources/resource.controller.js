import { asyncHandler } from "../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../common/utils/apiResponse.js";
import { ResourceService } from "./resource.service.js";

/**
 * Controller to get paginated public resources (formerly works).
 * GET /api/resources/getresources?page=1&size=10&keyword=""
 */
export const getResources = asyncHandler(async (req, res) => {
  const { page, size, keyword, q, search } = req.query;

  const result = await ResourceService.getResources({
    page,
    size,
    keyword: keyword ?? q ?? search ?? "",
  });
  if (!req.user) result.resources = result.resources.map(resource => ({
    ...resource,
    // Let guests browse two preview pages; the full images remain on the
    // authenticated detail endpoint. ResourceService also returns totalImages.
    images: (resource.images || []).slice(0, 2),
    downloadlink: "",
  }));

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Resources fetched successfully",
    data: result.resources,
    pagination: result.pagination,
  });
});

/**
 * Controller to get a single resource by ID.
 * GET /api/resources/getresource/:id
 */
export const getResourceById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!req.user) {
    return res.status(200).json({ success: true, message: "Sign in to view this resource", requiresAuthentication: true, data: null });
  }

  const resource = await ResourceService.getResourceById(id);

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Resource fetched successfully",
    data: resource,
  });
});

/**
 * Controller to get recent modified subject names with pagination.
 * GET /api/resources/recentsubjects?page=1&size=10
 */
export const getRecentSubjects = asyncHandler(async (req, res) => {
  const { page, size, limit } = req.query;

  const result = await ResourceService.getRecentSubjects({
    page,
    size: size || limit,
  });

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Recent subjects fetched successfully",
    data: result.subjects,
    subjectNames: result.subjectNames,
    pagination: result.pagination,
  });
});


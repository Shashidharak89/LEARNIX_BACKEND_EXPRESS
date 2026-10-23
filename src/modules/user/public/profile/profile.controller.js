import { asyncHandler } from "../../../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../../../common/utils/apiResponse.js";
import { UserProfileService } from "./profile.service.js";

/**
 * Controller to get paginated public updates for a specific user profile.
 * GET /api/user/public/profile/:id/updates?page=1&size=10&search=""
 */
export const getUserUpdates = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page, size, search, keyword, q } = req.query;

  const result = await UserProfileService.getUserUpdates(id, {
    page,
    size,
    search: search ?? keyword ?? q ?? "",
  });

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "User updates retrieved successfully",
    data: result.updates,
    pagination: result.pagination,
  });
});

/**
 * Controller to get paginated public resources (topics) for a specific user profile.
 * GET /api/user/public/profile/:id/resources?page=1&size=10&search=""
 */
export const getUserResources = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page, size, search, keyword, q } = req.query;

  const result = await UserProfileService.getUserResources(id, {
    page,
    size,
    search: search ?? keyword ?? q ?? "",
  });

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "User resources retrieved successfully",
    data: result.resources,
    pagination: result.pagination,
  });
});

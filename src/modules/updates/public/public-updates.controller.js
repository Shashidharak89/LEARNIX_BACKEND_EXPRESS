import { asyncHandler } from "../../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../../common/utils/apiResponse.js";
import { extractTokenFromHeader } from "../../../common/utils/auth.helper.js";
import { PublicUpdatesService } from "./public-updates.service.js";

/**
 * Controller to get paginated public updates.
 * GET /api/updates/getupdates?page=1&size=10&keyword=""
 */
export const getUpdates = asyncHandler(async (req, res) => {
  const { page, size, keyword, q, search } = req.query;

  const result = await PublicUpdatesService.getUpdates({
    page,
    size,
    keyword: keyword ?? q ?? search ?? "",
    userId: req.user?._id || null,
  });

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Updates fetched successfully",
    data: result.updates,
    pagination: result.pagination,
  });
});

/**
 * Controller to get a single update by ID (public, unlisted, or private with authorization).
 * GET /api/update/getupdate/:id, GET /api/updates/getupdate/:id
 */
export const getUpdateById = asyncHandler(async (req, res) => {
  if (!req.user) return res.status(401).json({ success: false, requiresAuthentication: true, message: "Sign in to view this update." });
  const { id } = req.params;
  const token = req.token || extractTokenFromHeader(req);

  const update = await PublicUpdatesService.getUpdateById(id, token);

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Update fetched successfully",
    data: update,
    extra: update,
  });
});


import { asyncHandler } from "../../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../../common/utils/apiResponse.js";
import { extractTokenFromHeader } from "../../../common/utils/auth.helper.js";
import { AuthorizedUserService } from "./authorized-user.service.js";

/**
 * Controller to fetch the currently authenticated user's information.
 * GET /api/user/authorized/me, GET /api/user/me
 * Header: Authorization: Bearer <jwt_token>
 */
export const getMe = asyncHandler(async (req, res) => {
  let user = req.user;

  if (!user) {
    const token = extractTokenFromHeader(req);
    user = await AuthorizedUserService.getCurrentUser(token);
  }

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "User profile retrieved successfully",
    data: { user },
  });
});

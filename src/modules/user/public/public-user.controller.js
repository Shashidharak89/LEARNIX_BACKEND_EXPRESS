import { asyncHandler } from "../../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../../common/utils/apiResponse.js";
import { extractTokenFromHeader } from "../../../common/utils/auth.helper.js";
import { PublicUserService } from "./public-user.service.js";

/**
 * Controller to verify JWT token and return authenticated user details.
 * GET/POST /api/user/public/verify, GET/POST /api/user/verify
 * Header: Authorization: Bearer <jwt_token> OR Body: { token: "..." }
 */
export const verifyUser = asyncHandler(async (req, res) => {
  const token = extractTokenFromHeader(req);
  const result = await PublicUserService.verifyUserToken(token);

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "User verified successfully",
    data: result,
    extra: {
      user: result.user,
    },
  });
});

/**
 * Controller to fetch a user's public profile and count of public subjects & topics.
 * GET /api/user/public/:id
 */
export const getPublicProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const profile = await PublicUserService.getPublicProfile(id);

  return ApiResponse.success(res, {
    statusCode: 200,
    message: "Public profile retrieved successfully",
    data: profile,
    extra: profile,
  });
});

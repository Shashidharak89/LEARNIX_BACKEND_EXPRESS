import { getUserFromToken } from "../../../common/utils/auth.helper.js";
import { ApiError } from "../../../common/utils/apiError.js";
import User from "../../../models/user/User.js";

export class AuthorizedUserService {
  /**
   * Retrieves profile for an authenticated user token.
   * @param {string} token
   */
  static async getCurrentUser(token) {
    if (!token) {
      throw new ApiError(401, "Authorization token is required");
    }

    const { user, error, statusCode } = await getUserFromToken(token);

    if (error || !user) {
      throw new ApiError(statusCode || 401, error || "Authentication required");
    }

    return user;
  }
}

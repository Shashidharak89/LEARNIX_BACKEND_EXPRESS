import { asyncHandler } from "../../../common/utils/asyncHandler.js";
import { ApiResponse } from "../../../common/utils/apiResponse.js";
import { extractTokenFromHeader } from "../../../common/utils/auth.helper.js";
import { AuthorizedUserService } from "./authorized-user.service.js";
import User from "../../../models/user/User.js";
import { CloudinaryService } from "../../../common/services/cloudinary.service.js";
import { ApiError } from "../../../common/utils/apiError.js";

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

export const updateProfile = asyncHandler(async (req, res) => {
  const newName = String(req.body?.newName ?? "").trim();
  const newUsn = req.body?.newUsn == null ? undefined : String(req.body.newUsn).trim();
  const newProfileUrl = req.body?.newProfileUrl == null ? undefined : String(req.body.newProfileUrl).trim();
  const file = req.uploadedFiles?.[0];

  if (req.body?.newName !== undefined && (!newName || newName.length > 100)) {
    throw new ApiError(400, "Name must be between 1 and 100 characters.");
  }
  if (newUsn !== undefined && (!newUsn || newUsn.length > 40)) {
    throw new ApiError(400, "Student ID must be between 1 and 40 characters.");
  }
  if (newProfileUrl !== undefined && newProfileUrl && !/^https:\/\//i.test(newProfileUrl)) {
    throw new ApiError(400, "Choose a valid profile image.");
  }
  if (file && !String(file.mimetype || "").startsWith("image/")) {
    throw new ApiError(400, "Please choose an image file for your profile.");
  }
  if (req.body?.newName === undefined && newUsn === undefined && newProfileUrl === undefined && !file) {
    throw new ApiError(400, "Make a change before saving your profile.");
  }

  const changes = {};
  if (req.body?.newName !== undefined) changes.name = newName;
  if (newUsn !== undefined) changes.usn = newUsn;
  if (newProfileUrl !== undefined) changes.profileimg = newProfileUrl;
  if (file) {
    const uploaded = await CloudinaryService.uploadBuffer(file.buffer, {
      folder: "learnix/profiles",
      resource_type: "image",
      filename: file.originalname,
    });
    changes.profileimg = uploaded.url;
  }

  let user;
  try {
    user = await User.findByIdAndUpdate(req.user._id, { $set: changes }, { new: true, runValidators: true }).select("-password -token").lean();
  } catch (error) {
    if (error?.code === 11000) throw new ApiError(409, "That student ID is already in use.");
    if (error?.name === "ValidationError") throw new ApiError(400, "Please check your profile details and try again.");
    throw error;
  }
  if (!user) throw new ApiError(404, "Your account could not be found.");
  return res.status(200).json({ success: true, message: "Profile updated successfully.", user });
});

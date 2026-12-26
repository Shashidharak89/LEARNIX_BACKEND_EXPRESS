import { asyncHandler } from "../../common/utils/asyncHandler.js";
import { HomeSearchService } from "./home-search.service.js";

export const searchHome = asyncHandler(async (req, res) => {
  const result = await HomeSearchService.search(req.query.q);
  return res.status(200).json({ success: true, ...result });
});

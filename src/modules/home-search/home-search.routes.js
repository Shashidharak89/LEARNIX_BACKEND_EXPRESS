import { Router } from "express";
import { trackSearches } from "../../common/services/activity-tracking.service.js";
import { searchHome } from "./home-search.controller.js";

const router = Router();
router.use(trackSearches);
router.get("/", searchHome);

export default router;

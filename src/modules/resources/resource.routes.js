import { Router } from "express";
import { getResources, getResourceById, getRecentSubjects } from "./resource.controller.js";
import { optionalAuthenticate } from "../../common/middleware/authenticate.js";
import { trackSearches } from "../../common/services/activity-tracking.service.js";

const router = Router();
router.use(trackSearches);

// GET /api/resources/getresources?page=1&size=10&keyword=""
router.get("/getresources", getResources);

// GET /api/resources/recentsubjects?page=1&size=10
router.get("/recentsubjects", getRecentSubjects);
router.get("/recent-subjects", getRecentSubjects);

// GET /api/resources/getresource/:id
router.get("/getresource/:id", optionalAuthenticate, getResourceById);

// GET /api/resources/getbytopicid/:id (alias for legacy compatibility)
router.get("/getbytopicid/:id", optionalAuthenticate, getResourceById);

export default router;


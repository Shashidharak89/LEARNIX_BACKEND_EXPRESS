import { Router } from "express";
import { getResources, getResourceById, getRecentSubjects } from "./resource.controller.js";
import { authenticate } from "../../common/middleware/authenticate.js";

const router = Router();

// GET /api/resources/getresources?page=1&size=10&keyword=""
router.get("/getresources", authenticate, getResources);

// GET /api/resources/recentsubjects?page=1&size=10
router.get("/recentsubjects", authenticate, getRecentSubjects);
router.get("/recent-subjects", authenticate, getRecentSubjects);

// GET /api/resources/getresource/:id
router.get("/getresource/:id", authenticate, getResourceById);

// GET /api/resources/getbytopicid/:id (alias for legacy compatibility)
router.get("/getbytopicid/:id", authenticate, getResourceById);

export default router;


import { Router } from "express";
import { getResources, getResourceById, getRecentSubjects } from "./resource.controller.js";
import { authenticate } from "../../common/middleware/authenticate.js";

const router = Router();

// GET /api/resources/getresources?page=1&size=10&keyword=""
router.get("/getresources", getResources);

// GET /api/resources/recentsubjects?page=1&size=10
router.get("/recentsubjects", getRecentSubjects);
router.get("/recent-subjects", getRecentSubjects);

// GET /api/resources/getresource/:id
router.get("/getresource/:id", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getResourceById);

// GET /api/resources/getbytopicid/:id (alias for legacy compatibility)
router.get("/getbytopicid/:id", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getResourceById);

export default router;


import { Router } from "express";
import { getUserUpdates, getUserResources } from "./profile.controller.js";

const router = Router({ mergeParams: true });

// GET /api/user/public/profile/:id/updates?page=1&size=10&search=""
router.get("/updates", getUserUpdates);

// GET /api/user/public/profile/:id/resources?page=1&size=10&search=""
router.get("/resources", getUserResources);

export default router;

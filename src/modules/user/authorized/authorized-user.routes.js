import { Router } from "express";
import { getMe, updateProfile } from "./authorized-user.controller.js";
import {
  getUserUpdates,
  updateUpdateById,
  deleteUpdateById,
} from "../../updates/authorized/authorized-updates.controller.js";
import { authenticate } from "../../../common/middleware/authenticate.js";
import { uploadFilesMiddleware } from "../../../common/middleware/upload.js";

const router = Router();

// Apply authentication to all authorized user routes
router.use(authenticate);

// Current user profile endpoints
// GET /me, POST /me, GET /profile
router.get("/me", getMe);
router.post("/me", getMe);
router.get("/profile", getMe);
router.put("/update-profile", uploadFilesMiddleware, updateProfile);

// Authenticated user updates endpoints
// GET /updates, GET /updates/getupdates
router.get("/updates", getUserUpdates);
router.get("/updates/getupdates", getUserUpdates);

// UPDATE & DELETE user update endpoints
// PUT/PATCH /updates/:id, DELETE /updates/:id
router.put("/updates/:id", updateUpdateById);
router.patch("/updates/:id", updateUpdateById);
router.delete("/updates/:id", deleteUpdateById);

export default router;

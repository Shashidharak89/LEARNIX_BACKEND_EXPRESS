import { Router } from "express";
import { verifyUser, getPublicProfile } from "./public-user.controller.js";

const router = Router();

// User verification endpoints
// GET /verify, POST /verify, GET /verify-token, POST /verify-token
router.get("/verify", verifyUser);
router.post("/verify", verifyUser);
router.get("/verify-token", verifyUser);
router.post("/verify-token", verifyUser);

// Public profile endpoints
// GET /profile/:id, GET /public-profile/:id, GET /:id
router.get("/profile/:id", getPublicProfile);
router.get("/public-profile/:id", getPublicProfile);
router.get("/:id", getPublicProfile);

export default router;

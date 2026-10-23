import { Router } from "express";
import authorizedUserRoutes from "./authorized/authorized-user.routes.js";
import publicUserRoutes from "./public/public-user.routes.js";

const router = Router();

// Authorized user routes: handles /api/user/authorized/*
router.use("/authorized", authorizedUserRoutes);

// Public user routes: handles /api/user/public/* (e.g., /api/user/public/:id, /api/user/public/verify)
router.use("/public", publicUserRoutes);

// Backward-compatible root-level mounts
// Handles /api/user/me, /api/user/profile, /api/user/updates
router.use("/", authorizedUserRoutes);

// Handles /api/user/verify, /api/user/verify-token, etc.
router.use("/", publicUserRoutes);

export default router;

import { asyncHandler } from "../../common/utils/asyncHandler.js";
import {getLearnLaterItems, addToLearnLater, removeFromLearnLater} from "../library/learnLater.js";
import { Router } from "express";
import publicUpdatesRoutes from "./public/public-updates.routes.js";
import authorizedUpdatesRoutes from "./authorized/authorized-updates.routes.js";
import latestTitlesRoutes from "./latest-titles/latest-titles.routes.js";
import { authenticate } from "../../common/middleware/authenticate.js";
import { uploadFilesMiddleware } from "../../common/middleware/upload.js";
import {
  createUpdateDirect,
  updateUpdateById,
  deleteUpdateById,
} from "./authorized/authorized-updates.controller.js";

const router = Router();

// Backwards-compatible Android updates library endpoints.
router.get("/learn-later", authenticate, asyncHandler(async (req,res) => {
  res.json(await getLearnLaterItems(String(req.user._id), {type:"update"}));
}));
router.put("/learn-later/:id", authenticate, asyncHandler(async (req,res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(400);
  res.json(await addToLearnLater(String(req.user._id), {type:"update",targetId:req.params.id,
    title:req.body.title,url:"/updates/"+req.params.id}));
}));
router.delete("/learn-later/:id", authenticate, asyncHandler(async (req,res) => {
  await removeFromLearnLater(String(req.user._id), {type:"update",targetId:req.params.id});
  res.sendStatus(204);
}));

// Authorized user updates endpoints (re
// quires Authorization header)
// Handles /api/updates/user/* and /api/updates/authorized/*
router.use("/user", authorizedUpdatesRoutes);
router.use("/authorized", authorizedUpdatesRoutes);

// Root-level authorized create update endpoints with multiple file uploads (requires Authorization header)
// POST /api/updates/upload, POST /api/updates/create, POST /api/updates
router.get("/upload", authenticate, (req, res) => {
  res.status(200).json({
    success: true,
    message: "Learnix Updates upload endpoint. Use POST with multipart/form-data for direct upload or WebSocket at /ws/updates/upload",
  });
});
router.post("/upload", authenticate, uploadFilesMiddleware, createUpdateDirect);
router.post("/create", authenticate, uploadFilesMiddleware, createUpdateDirect);
router.post("/", authenticate, uploadFilesMiddleware, createUpdateDirect);

// Root-level authorized update endpoints (requires Authorization header)
// PUT /api/updates/:id, PATCH /api/updates/:id, PUT /api/update/:id
router.put("/:id", authenticate, uploadFilesMiddleware, updateUpdateById);
router.patch("/:id", authenticate, uploadFilesMiddleware, updateUpdateById);
router.put("/update/:id", authenticate, uploadFilesMiddleware, updateUpdateById);

// Root-level authorized delete endpoints (requires Authorization header)
// DELETE /api/updates/:id, DELETE /api/update/:id, DELETE /api/updates/delete/:id
router.delete("/:id", authenticate, deleteUpdateById);
router.delete("/delete/:id", authenticate, deleteUpdateById);
router.delete("/deleteupdate/:id", authenticate, deleteUpdateById);

// Redis-cached latest titles endpoint: /api/updates/latest-titles
router.get("/latest-titles", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next());
router.get("/getlatesttitles", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next());
router.use("/", latestTitlesRoutes);

// Public updates endpoints: /api/updates/getupdates, /api/updates/getupdate/:id
router.get("/getupdates", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next());
router.get("/getupdate/:id", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next());
router.use("/", publicUpdatesRoutes);

export default router;



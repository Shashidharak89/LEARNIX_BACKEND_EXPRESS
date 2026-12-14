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

// Use the website's account library so saves are visible on both clients.
const library = "https://www.learnixweb.duckdns.org/api/learn-later";
async function forwardLibrary(req, res, next) {
  try {
    const id = req.params.id;
    if (id && !/^[a-f0-9]{24}$/i.test(id)) return res.sendStatus(400);
    const isAdd = req.method === "PUT";
    const url = req.method === "GET" ? library + "?type=update" :
      isAdd ? library : library + "/" + encodeURIComponent("update#" + id);
    const upstream = await fetch(url, {
      method: isAdd ? "POST" : req.method,
      headers: { Authorization: req.headers.authorization, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: isAdd ? JSON.stringify({ type: "update", targetId: id, action: "add",
        title: String(req.body?.title || "Update"), url: "/updates/" + id }) : undefined
    });
    res.status(upstream.status).json(await upstream.json());
  } catch (error) { next(error); }
}
router.get("/learn-later", authenticate, forwardLibrary);
router.put("/learn-later/:id", authenticate, forwardLibrary);
router.delete("/learn-later/:id", authenticate, forwardLibrary);

// Authorized user updates endpoints (re
// quires Authorization header)
// Handles /api/updates/user/* and /api/updates/authorized/*
router.use("/user", authorizedUpdatesRoutes);
router.use("/authorized", authorizedUpdatesRoutes);

// Root-level authorized create update endpoints with multiple file uploads (requires Authorization header)
// POST /api/updates/upload, POST /api/updates/create, POST /api/updates
router.get("/upload", (req, res) => {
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
router.use("/", latestTitlesRoutes);

// Public updates endpoints: /api/updates/getupdates, /api/updates/getupdate/:id
router.use("/", publicUpdatesRoutes);

export default router;



import { Router } from "express";
import { getFiles, getFilesBySubject, getExternalFilesBySubject } from "./files.controller.js";
import { authenticate } from "../../../../common/middleware/authenticate.js";

const router = Router();

// GET /api/sm/v1/files/by-subject/external
router.get("/by-subject/external", authenticate, getExternalFilesBySubject);

// GET /api/sm/v1/files/by-subject
router.get("/by-subject", authenticate, getFilesBySubject);

// GET /api/sm/v1/files
router.get("/", authenticate, getFiles);

export default router;


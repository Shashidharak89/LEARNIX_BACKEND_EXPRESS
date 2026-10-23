import { Router } from "express";
import { getFiles, getFilesBySubject, getExternalFilesBySubject } from "./files.controller.js";

const router = Router();

// GET /api/sm/v1/files/by-subject/external
router.get("/by-subject/external", getExternalFilesBySubject);

// GET /api/sm/v1/files/by-subject
router.get("/by-subject", getFilesBySubject);

// GET /api/sm/v1/files
router.get("/", getFiles);

export default router;


import { Router } from "express";
import { getFiles, getFilesBySubject, getExternalFilesBySubject } from "./files.controller.js";
import { authenticate } from "../../../../common/middleware/authenticate.js";

const router = Router();

// GET /api/sm/v1/files/by-subject/external
router.get("/by-subject/external", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getExternalFilesBySubject);

// GET /api/sm/v1/files/by-subject
router.get("/by-subject", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getFilesBySubject);

// GET /api/sm/v1/files
router.get("/", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getFiles);

export default router;


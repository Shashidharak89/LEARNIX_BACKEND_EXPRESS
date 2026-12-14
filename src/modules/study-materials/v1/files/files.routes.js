import { Router } from "express";
import { getFiles, getFilesBySubject, getExternalFilesBySubject } from "./files.controller.js";
import { optionalAuthenticate } from "../../../../common/middleware/authenticate.js";

const router = Router();

// GET /api/sm/v1/files/by-subject/external
router.get("/by-subject/external", optionalAuthenticate, getExternalFilesBySubject);

// GET /api/sm/v1/files/by-subject
router.get("/by-subject", optionalAuthenticate, getFilesBySubject);

// GET /api/sm/v1/files
router.get("/", optionalAuthenticate, getFiles);

export default router;


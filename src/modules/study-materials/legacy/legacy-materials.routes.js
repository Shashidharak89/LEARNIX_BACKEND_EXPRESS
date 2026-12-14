import { Router } from "express";
import { getLegacyStudyMaterials } from "./legacy-materials.controller.js";
import { authenticate } from "../../../common/middleware/authenticate.js";
import { getFullTree } from "../tree/tree.controller.js";

const router = Router();

// GET /api/study-materials
router.get("/", (req, res, next) => req.headers.authorization?.trim() ? authenticate(req, res, next) : next(), getLegacyStudyMaterials);
router.get("/tree", getFullTree);

export default router;

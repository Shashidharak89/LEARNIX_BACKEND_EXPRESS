import { Router } from "express";
import { getLegacyStudyMaterials } from "./legacy-materials.controller.js";
import { authenticate } from "../../../common/middleware/authenticate.js";
import { getFullTree } from "../tree/tree.controller.js";

const router = Router();

// GET /api/study-materials
router.get("/", authenticate, getLegacyStudyMaterials);
router.get("/tree", authenticate, getFullTree);

export default router;

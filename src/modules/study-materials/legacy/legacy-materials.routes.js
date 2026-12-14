import { Router } from "express";
import { getLegacyStudyMaterials } from "./legacy-materials.controller.js";
import { optionalAuthenticate } from "../../../common/middleware/authenticate.js";
import { getFullTree } from "../tree/tree.controller.js";

const router = Router();

// GET /api/study-materials
router.get("/", optionalAuthenticate, getLegacyStudyMaterials);
router.get("/tree", getFullTree);

export default router;

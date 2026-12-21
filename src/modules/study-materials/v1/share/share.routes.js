import { Router } from "express";
import { optionalAuthenticate } from "../../../../common/middleware/authenticate.js";
import { getSharedStudyMaterial } from "./share.controller.js";

const router = Router();
router.get("/", optionalAuthenticate, getSharedStudyMaterial);

export default router;

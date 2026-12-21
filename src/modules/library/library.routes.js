import express from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import cloudinary from "../../config/cloudinary.js";
import { authenticate } from "../../common/middleware/authenticate.js";
import { asyncHandler } from "../../common/utils/asyncHandler.js";
import { listKeepItems, createKeepItem, updateKeepItem, deleteKeepItem, getKeepItem } from "./keep.js";
import { KEEP_TYPES, KEEP_FILE_LIMIT, keepContentError, keepWebUrl } from "./keepFields.js";
import { normalizeKeepFile, ownsKeepFile, removeKeepFile, keepFileFolder } from "./keepFile.js";
import { getLearnLaterItems, addToLearnLater, removeFromLearnLater } from "./learnLater.js";

const router = express.Router();
router.use(authenticate, express.json({ limit: "200kb" }));
router.use((req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const uid = req => String(req.user._id);
router.get("/learn-later", asyncHandler(async (req, res) => {
  res.json(await getLearnLaterItems(uid(req), {
    type: req.query.type,
    search: req.query.q,
    sort: req.query.sort,
    page: req.query.page,
    limit: req.query.limit,
  }));
}));
router.post("/learn-later", asyncHandler(async (req, res) => {
  const {type, targetId, title, url} = req.body;
  if (!["update","resource","study-material","question-paper"].includes(type) ||
      typeof targetId !== "string" || !targetId.trim()) return res.sendStatus(400);
  res.json({item: await addToLearnLater(uid(req), {type, targetId, title, url})});
}));
router.delete("/learn-later/:id", asyncHandler(async (req, res) => {
  await removeFromLearnLater(uid(req), { itemId: req.params.id }); res.sendStatus(204);
}));
router.get("/keep", asyncHandler(async (req, res) => res.json(await listKeepItems(uid(req), req.query))));
const upload = multer({limits: {fileSize: KEEP_FILE_LIMIT, files: 1, fields: 0}});
router.post("/keep/upload", upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) return res.sendStatus(400);
  const file = req.file;
  const name = file.originalname.slice(-180).replace(/[^a-zA-Z0-9._-]/g, "_");
  const stored = await new Promise((resolve,reject) => {
    const stream = cloudinary.uploader.upload_stream({resource_type:"raw", type:"authenticated",
      folder:keepFileFolder(uid(req)), public_id:randomUUID()+"_"+name, overwrite:false},
      (err,data) => err ? reject(err) : resolve(data));
    stream.on("error",reject); stream.end(file.buffer);
  });
  res.status(201).json({file:{name:file.originalname, size:file.size, mimeType:file.mimetype,
    resourceType:"raw", publicId:stored.public_id}});
}));
async function save(req,res) {
  const id = req.params.id, user = uid(req), body = req.body;
  if (id && typeof body.pinned === "boolean" && !body.type) {
    return res.json(await updateKeepItem(user,id,{pinned:body.pinned}));
  }
  if (!KEEP_TYPES.includes(body.type)) return res.sendStatus(400);
  const file = body.type === "file" ? normalizeKeepFile(user,body.file) : null;
  if (body.file && !file) return res.sendStatus(400);
  const error = keepContentError({...body,file:file || (id && body.type === "file")});
  if (error) return res.status(400).json({error});
  const draft = {title:body.title, content:body.content, type:body.type, file,
    url:body.type === "link" ? keepWebUrl(body.url).href : ""};
  if (!id) return res.status(201).json({item:await createKeepItem(user,draft)});
  const {previous,item} = await updateKeepItem(user,id,draft);
  if (file && file.publicId !== previous.file?.publicId) await removeKeepFile(user,previous.file);
  res.json({item});
}
router.post("/keep", asyncHandler(save));
router.param("keepId",(req,res,next,id) => /^keep#[a-f0-9-]{36}$/i.test(id) ? next() : res.sendStatus(404));
router.patch("/keep/:keepId", asyncHandler((req,res) => {req.params.id=req.params.keepId; return save(req,res);}));
router.delete("/keep/:keepId", asyncHandler(async (req,res) => {
  const item = await deleteKeepItem(uid(req),req.params.keepId);
  await removeKeepFile(uid(req),item.file);
  res.sendStatus(204);
}));
router.get("/keep/:keepId", asyncHandler(async (req,res) => {
    const userId = uid(req);
    const item = await getKeepItem(userId,req.params.keepId);
    if (!item) return res.sendStatus(404);
    const file = item.file;
    if (!ownsKeepFile(userId, file)) return res.sendStatus(404);
    const preview = req.query.preview === "1";
    const safePreviewType = /^(image\/(jpeg|png|gif|webp)|application\/pdf|text\/(plain|markdown|csv))$/i;
    const mimeType = preview && safePreviewType.test(file.mimeType || "") ? file.mimeType : "application/octet-stream";

    // Raw Cloudinary public IDs already include the original extension.
    const signedUrl = cloudinary.utils.private_download_url(file.publicId, "", {
      resource_type: "raw", type: "authenticated", attachment: !preview,
      expires_at: Math.floor(Date.now() / 1000) + 60,
    });
    const upstream = await fetch(signedUrl, { cache: "no-store" });
    if (!upstream.ok || !upstream.body) return res.sendStatus(502);
    const originalName = typeof file.name === "string" && file.name ? file.name : "saved-file";
    const filename = encodeURIComponent(originalName.toWellFormed())
      .replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
    res.set({
      "Content-Type": mimeType,
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
      "X-Content-Type-Options": "nosniff"
    });
    await pipeline(Readable.fromWeb(upstream.body), res);
}));
router.use((error,req,res,next) => {
  if (error.name === "ConditionalCheckFailedException") return res.sendStatus(404);
  if (error.code === "LIMIT_FILE_SIZE") return res.sendStatus(413);
  next(error);
});
export default router;

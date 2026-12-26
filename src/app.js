import libraryRoutes from "./modules/library/library.routes.js";
import notificationRoutes from "./modules/notifications/notifications.routes.js";
import express from "express";
import cors from "cors";
import updateRoutes from "./modules/updates/update.routes.js";
import resourceRoutes from "./modules/resources/resource.routes.js";
import userRoutes from "./modules/user/user.routes.js";
import smRoutes from "./modules/study-materials/study-materials.routes.js";
import legacyStudyMaterialsRoutes from "./modules/study-materials/legacy/legacy-materials.routes.js";
import qpRoutes from "./modules/question-papers/question-papers.routes.js";
import { downloadPdf } from "./modules/question-papers/pdf/pdf.controller.js";
import { errorHandler } from "./common/middleware/errorHandler.js";
import { ApiError } from "./common/utils/apiError.js";
import authSessionRoutes from "./modules/auth-sessions/auth-sessions.routes.js";
import googleAuthRoutes from "./modules/auth/google-auth.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import { authenticate } from "./common/middleware/authenticate.js";
import mongoose from "mongoose";
import { connectDB } from "./config/database.js";
import { env } from "./config/env.js";
import { trackAuthenticatedRequest } from "./common/services/activity-tracking.service.js";

const app = express();
// The API is served behind one trusted reverse proxy by default. Override
// TRUST_PROXY_HOPS when the production proxy chain has a different length.
app.set("trust proxy", env.TRUST_PROXY_HOPS);

// Global Middlewares
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Client-Type", "X-Device-Type", "X-Device-OS", "X-Device-Browser", "X-Device-Id"],
  })
);

app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Authenticated requests are recorded after successful responses without
// changing their response payload or waiting for DynamoDB writes.
app.use(trackAuthenticatedRequest);

// Health Check
app.get("/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? "OK" : "DEGRADED",
    database: connected ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

// WebSocket endpoints HTTP informational status
app.get(["/ws/updates/upload", "/ws/updates", "/api/updates/ws"], (req, res) => {
  res.status(200).json({
    success: true,
    message: "Learnix Updates WebSocket upload endpoint. Connect using WebSocket protocol (ws:// or wss://).",
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB is connected even if this app is mounted without server.js.
// This prevents APIs from hanging on Mongoose's buffered operations.
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("[Database] API request rejected because MongoDB is unavailable:", error.message);
    next(new ApiError(503, "Learnix data is temporarily unavailable. Check the Express server MongoDB configuration."));
  }
});

app.use("/api/library", libraryRoutes);
app.use("/api", notificationRoutes);
app.use("/api/auth/sessions", authSessionRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/auth", googleAuthRoutes);

// Feature Routes
// Mount both /api/updates and /api/update to handle /api/updates/getupdates and /api/update/getupdate/:id
app.use("/api/updates", updateRoutes);
app.use("/api/update", authenticate, updateRoutes);

// Resources routes: /api/resources/getresources and legacy /api/work aliases
app.use("/api/resources", resourceRoutes);
app.use("/api/work", resourceRoutes);

// Study Materials routes: /api/study-materials, /api/sm/tree, /api/sm/v1/*
app.use("/api/study-materials", legacyStudyMaterialsRoutes);
app.use("/api/sm", smRoutes);

// Question Papers routes: /api/qp/v1/*, /api/qp/download-pdf
app.use("/api/qp", qpRoutes);

// Shared PDF generation endpoint for QP and Works
app.post("/api/work/download-pdf", authenticate, downloadPdf);

// User & Auth routes: /api/user/me, /api/auth/me, /api/me
app.use("/api/user", userRoutes);
app.use("/api/auth", userRoutes);
app.use("/api", userRoutes);

// 404 Route Handler
app.use((req, res, next) => {
  next(new ApiError(404, "The requested endpoint was not found."));
});

// Central Error Handling Middleware
app.use(errorHandler);

export default app;

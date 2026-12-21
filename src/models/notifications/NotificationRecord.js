import mongoose from "mongoose";

const notificationRecordSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 80 },
  message: { type: String, required: true, maxlength: 500 },
  imageUrl: { type: String, default: "", maxlength: 2048 },
  destination: { type: String, default: "", maxlength: 500 },
  audience: { type: String, enum: ["all", "user", "test"], required: true },
  targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  notificationType: { type: String, enum: ["manual", "automatic", "test"], default: "manual" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, default: null, unique: true, sparse: true },
  createdAt: { type: Date, default: Date.now },
  scheduledAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
  status: { type: String, enum: ["pending", "processing", "sent", "failed", "partially failed", "cancelled"], default: "pending", index: true },
  fcmMessageIds: { type: [String], default: [] },
  successCount: { type: Number, default: 0 },
  failureCount: { type: Number, default: 0 },
  error: { type: String, default: "" },
  leaseUntil: { type: Date, default: null },
}, { versionKey: false });

notificationRecordSchema.index({ status: 1, scheduledAt: 1, leaseUntil: 1 });
notificationRecordSchema.index({ createdAt: -1 });
export default mongoose.models.NotificationRecord || mongoose.model("NotificationRecord", notificationRecordSchema);

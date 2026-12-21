import mongoose from "mongoose";

const notificationTokenSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  token: { type: String, required: true, unique: true, select: false },
  deviceId: { type: String, required: true },
  topicOptIn: { type: Boolean, default: true },
  lastRegisteredAt: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.models.NotificationToken || mongoose.model("NotificationToken", notificationTokenSchema);

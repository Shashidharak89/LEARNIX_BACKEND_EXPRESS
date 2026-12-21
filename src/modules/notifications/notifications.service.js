import { applicationDefault, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import NotificationToken from "../../models/notifications/NotificationToken.js";
import NotificationRecord from "../../models/notifications/NotificationRecord.js";

function messaging() {
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || "learnix-learn-smarter";
    initializeApp({ credential: applicationDefault(), projectId });
  }
  return getMessaging(getApp());
}

function messagePayload(record) {
  const data = { title: record.title, message: record.message, destination: record.destination || "" };
  if (record.imageUrl) data.imageUrl = record.imageUrl;
  return { notification: { title: record.title, body: record.message, ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}) }, data };
}

function isInvalidTokenError(code = "") {
  return code.includes("registration-token-not-registered") || code.includes("invalid-registration-token");
}
function isTransientError(code = "") {
  return ["server-unavailable", "internal-error", "unknown-error", "timeout"].some(value => code.includes(value));
}
const backoff = attempt => new Promise(resolve => setTimeout(resolve, 400 * (2 ** attempt)));

export async function deliverNotification(record) {
  const fcm = messaging();
  const payload = messagePayload(record);
  let successCount = 0, failureCount = 0;
  const fcmMessageIds = [], errors = [];

  if (record.audience === "all") {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const messageId = await fcm.send({ ...payload, topic: "learnix_all_users", android: { priority: "high" } });
        return { successCount: 1, failureCount: 0, fcmMessageIds: [messageId], errors: [] };
      } catch (error) {
        if (!isTransientError(error?.code || "") || attempt === 2) throw error;
        await backoff(attempt);
      }
    }
  }

  const query = record.audience === "test" ? { userId: record.createdBy } : { userId: record.targetUserId };
  const devices = await NotificationToken.find(query).select("+token userId").lean();
  if (!devices.length) throw new Error(record.audience === "test" ? "No registered test device found for this admin." : "The selected user has no registered notification devices.");

  for (let offset = 0; offset < devices.length; offset += 500) {
    let pending = devices.slice(offset, offset + 500);
    for (let attempt = 0; pending.length && attempt < 3; attempt += 1) {
      let response;
      try {
        response = await fcm.sendEachForMulticast({ ...payload, tokens: pending.map(device => device.token), android: { priority: "high" } });
      } catch (error) {
        if (isTransientError(error?.code || "") && attempt < 2) { await backoff(attempt); continue; }
        failureCount += pending.length;
        errors.push(error?.message || "FCM batch request failed.");
        pending = [];
        break;
      }
      const retry = [];
      response.responses.forEach((result, index) => {
        if (result.success) {
          successCount += 1;
          fcmMessageIds.push(result.messageId);
        } else if (isTransientError(result.error?.code || "") && attempt < 2) {
          retry.push(pending[index]);
        } else {
          failureCount += 1;
          errors.push(result.error?.message || "FCM rejected a token.");
          if (isInvalidTokenError(result.error?.code)) {
            NotificationToken.deleteOne({ _id: pending[index]._id }).catch(() => {});
          }
        }
      });
      pending = retry;
      if (pending.length) await backoff(attempt);
    }
  }
  if (successCount === 0) throw new Error(errors[0] || "FCM rejected all device tokens.");
  return { successCount, failureCount, fcmMessageIds, errors };
}

export async function sendRecord(record) {
  try {
    const result = await deliverNotification(record);
    record.status = result.failureCount ? "partially failed" : "sent";
    record.successCount = result.successCount;
    record.failureCount = result.failureCount;
    record.fcmMessageIds = result.fcmMessageIds;
    record.error = result.errors.slice(0, 20).join("; ").slice(0, 4000);
    record.sentAt = new Date();
    record.leaseUntil = null;
    await record.save();
    return record;
  } catch (error) {
    record.status = "failed";
    record.failureCount = Math.max(1, record.failureCount || 0);
    record.error = String(error?.message || "FCM send failed").slice(0, 4000);
    record.sentAt = new Date();
    record.leaseUntil = null;
    await record.save();
    throw error;
  }
}

export async function notifyAfterPublish({ title, message, destination, createdBy, idempotencyKey }) {
  let record = await NotificationRecord.findOne({ idempotencyKey });
  if (record) return record;
  try {
    record = await NotificationRecord.create({
      title: String(title || "Learnix update").slice(0, 80),
      message: String(message || "New content is available on Learnix.").slice(0, 500),
      imageUrl: "", destination: String(destination || "").slice(0, 500), audience: "all",
      notificationType: "automatic", createdBy, idempotencyKey,
      status: "processing", scheduledAt: new Date(), leaseUntil: new Date(Date.now() + 120_000),
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return NotificationRecord.findOne({ idempotencyKey });
  }
  return sendRecord(record);
}

let schedulerTimer = null;
let schedulerBusy = false;
export function startNotificationScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    if (schedulerBusy) return;
    schedulerBusy = true;
    try {
      for (let count = 0; count < 10; count += 1) {
        const now = new Date();
        const record = await NotificationRecord.findOneAndUpdate(
          { $or: [
            { status: "pending", scheduledAt: { $lte: now } },
            { status: "processing", leaseUntil: { $lte: now } },
          ] },
          { $set: { status: "processing", leaseUntil: new Date(Date.now() + 120_000) } },
          { sort: { scheduledAt: 1 }, new: true }
        );
        if (!record) break;
        await sendRecord(record).catch(error => console.error("[Notifications] Scheduled delivery failed:", error.message));
      }
    } catch (error) {
      console.error("[Notifications] Scheduler iteration failed:", error.message);
    } finally { schedulerBusy = false; }
  }, 10_000);
  schedulerTimer.unref?.();
}

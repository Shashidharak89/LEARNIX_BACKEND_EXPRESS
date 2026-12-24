import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, WidthType } from "docx";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "Learnix-Express-API-Reference.docx");
const routeRoot = path.join(root, "src");

async function jsFiles(dir) {
  const items = await fs.readdir(dir, { withFileTypes: true });
  const found = [];
  for (const item of items) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) found.push(...await jsFiles(file));
    else if (item.isFile() && item.name.endsWith(".routes.js")) found.push(file);
  }
  return found;
}

const mountFor = relative => {
  if (relative.startsWith("modules/auth/")) return "/api/auth";
  if (relative.startsWith("modules/auth-sessions/")) return "/api/auth/sessions";
  if (relative.startsWith("modules/library/")) return "/api/library";
  if (relative.startsWith("modules/notifications/")) return "/api";
  if (relative.startsWith("modules/resources/")) return "/api/resources";
  if (relative.startsWith("modules/study-materials/legacy/")) return "/api/study-materials";
  if (relative.startsWith("modules/study-materials/tree/")) return "/api/sm/tree";
  if (relative.startsWith("modules/study-materials/v1/")) return `/api/sm/v1/${relative.split("/").at(-2)}`;
  if (relative.startsWith("modules/study-materials/")) return "/api/sm";
  if (relative.startsWith("modules/question-papers/pdf/")) return "/api/qp";
  if (relative.startsWith("modules/question-papers/v1/")) return `/api/qp/v1/${relative.split("/").at(-2)}`;
  if (relative.startsWith("modules/question-papers/")) return "/api/qp";
  if (relative.startsWith("modules/updates/public/")) return "/api/updates";
  if (relative.startsWith("modules/updates/latest-titles/")) return "/api/updates";
  if (relative.startsWith("modules/updates/authorized/")) return "/api/updates";
  if (relative.startsWith("modules/updates/")) return "/api/updates";
  if (relative.startsWith("modules/user/")) return "/api/user";
  return "(see source mount)";
};

const routes = [];
for (const file of await jsFiles(routeRoot)) {
  const source = await fs.readFile(file, "utf8");
  const relative = path.relative(routeRoot, file).split(path.sep).join("/");
  const base = mountFor(relative);
  const matcher = /router\.(get|post|put|patch|delete)\(\s*("([^"]*)"|'([^']*)')/g;
  for (const match of source.matchAll(matcher)) {
    const method = match[1].toUpperCase();
    const route = match[3] ?? match[4] ?? "";
    const fullPath = `${base}${route === "/" ? "" : route}`;
    routes.push({ method, path: fullPath || "/", source: relative });
  }
}
for (const route of [
  { method: "GET", path: "/health", source: "src/app.js" },
  { method: "GET", path: "/ws/updates/upload", source: "src/app.js (WebSocket info)" },
  { method: "GET", path: "/ws/updates", source: "src/app.js (WebSocket info)" },
  { method: "GET", path: "/api/updates/ws", source: "src/app.js (WebSocket info)" },
]) routes.push(route);
routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

const p = (text, options = {}) => new Paragraph({ text, ...options });
const code = text => p(text, { style: "Code" });
const cell = text => new TableCell({ children: [p(text)] });
const authDetails = [
  {
    title: "POST /api/auth/otp/send — Send sign-in OTP",
    purpose: "Sends a six-digit email code to an existing Learnix account. A 60-second resend cooldown and a 30-minute code lifetime apply.",
    request: { email: "student@example.com" },
    success: { message: "OTP sent successfully", expiresIn: 1800 },
    errors: "400 invalid email; 404 account not found; 429 resend cooldown; 500/503 mail or server failure.",
  },
  {
    title: "POST /api/auth/otp/verify — Verify code and issue one-time challenge",
    purpose: "Verifies the email code without signing in or changing the password. The returned challenge is short lived and can be consumed once by the completion endpoint.",
    request: { email: "student@example.com", otp: "123456" },
    success: { success: true, otpChallenge: "<short-lived-signed-challenge>", expiresIn: 300, message: "Email verified. Choose whether to continue or reset your password." },
    errors: "400 invalid/expired code; 401 invalid challenge state; 429 too many code attempts; 404 account not found.",
  },
  {
    title: "POST /api/auth/otp/complete — Continue sign-in or reset password",
    purpose: "Both post-verification choices use this endpoint. The verified challenge is consumed atomically. Login creates a native session. Password reset updates the password, revokes prior sessions, and creates a new native session; no second OTP is sent.",
    request: { otpChallenge: "<challenge-from-verify>", action: "login" },
    success: { success: true, action: "login", message: "Logged in successfully.", token: "<access-token>", refreshToken: "<refresh-token>", sessionId: "<uuid>", deviceId: "<device-id>", expiresIn: 900, user: { _id: "<user-id>", name: "Student", usn: "USN123", email: "student@example.com", role: "user", plan: "basic", balance: 0 } },
    resetRequest: { otpChallenge: "<challenge-from-verify>", action: "reset-password", newPassword: "new-secret", confirmPassword: "new-secret" },
    resetSuccess: { success: true, action: "reset-password", message: "Password reset successfully and you are signed in.", token: "<access-token>", refreshToken: "<refresh-token>", sessionId: "<uuid>", deviceId: "<device-id>", expiresIn: 900, user: { _id: "<user-id>", name: "Student", usn: "USN123", email: "student@example.com", role: "user", plan: "basic", balance: 0 } },
    errors: "400 invalid action/password/mismatch; 401 expired, invalid, or already-used challenge; 404 account missing.",
  },
  {
    title: "POST /api/auth/app-google — Google native sign-in",
    purpose: "Validates the Google ID credential against configured client audiences and creates or signs in a native account.",
    request: { credential: "<google-id-token>", clientType: "native", usn: "USN123 (required only for first-time account creation)" },
    success: { success: true, isNewUser: false, token: "<access-token>", refreshToken: "<refresh-token>", sessionId: "<uuid>", deviceId: "<device-id>", user: { _id: "<user-id>", name: "Student", usn: "USN123", email: "student@example.com", role: "user", plan: "basic" } },
    errors: "400 missing or invalid data; 401 rejected Google credential/audience; 404 account requires USN; 409 USN already used.",
  },
  {
    title: "POST /api/auth/refresh — Rotate native session tokens",
    purpose: "Rotates the 15-minute access token and one-time refresh token for an active native session. The session remains active for up to 30 days and is one of at most five active devices per user.",
    request: { refreshToken: "<current-refresh-token>" },
    success: { token: "<new-access-token>", accessToken: "<new-access-token>", refreshToken: "<new-refresh-token>", sessionId: "<uuid>", deviceId: "<device-id>", expiresIn: 900 },
    errors: "401 refresh token expired, reused, or session revoked; 500 server failure.",
  },
  {
    title: "POST /api/auth/logout — Revoke current native session",
    purpose: "Revokes only the current device session. Send its access token in Authorization and its refresh token in the request body as a fallback if the access token has expired. Logging into a sixth device revokes the oldest active device session (FIFO).",
    request: { refreshToken: "<current-refresh-token>" },
    success: { success: true, revoked: true },
    errors: "200 success is returned even if the session was already invalid; 500 server failure.",
  },
];

const children = [
  p("Learnix Express API Reference", { heading: HeadingLevel.TITLE }),
  p("Generated from the Express route source. Run `npm run docs:api` to regenerate. `npm start` and `npm run dev` also regenerate this file before the server starts.", { spacing: { after: 240 } }),
  p("Base URL", { heading: HeadingLevel.HEADING_1 }),
  code("https://<your-express-host>"),
  p("Authentication", { heading: HeadingLevel.HEADING_1 }),
  p("For protected endpoints send `Authorization: Bearer <access-token>`. Native login tokens expire after 15 minutes; session records have a 30-day lifetime. Send JSON requests with `Content-Type: application/json`. Do not log OTPs, passwords, or session tokens."),
  p("Email OTP sign-in and password reset", { heading: HeadingLevel.HEADING_1 }),
];
for (const detail of authDetails) {
  children.push(p(detail.title, { heading: HeadingLevel.HEADING_2 }));
  children.push(p(detail.purpose));
  children.push(p("Request body", { heading: HeadingLevel.HEADING_3 }), code(JSON.stringify(detail.request, null, 2)));
  if (detail.resetRequest) children.push(p("Password-reset request body", { heading: HeadingLevel.HEADING_3 }), code(JSON.stringify(detail.resetRequest, null, 2)));
  children.push(p("Success response example", { heading: HeadingLevel.HEADING_3 }), code(JSON.stringify(detail.success, null, 2)));
  if (detail.resetSuccess) children.push(p("Password-reset success response", { heading: HeadingLevel.HEADING_3 }), code(JSON.stringify(detail.resetSuccess, null, 2)));
  children.push(p(`Error responses: ${detail.errors}`), p(""));
}

children.push(p("Library pagination", { heading: HeadingLevel.HEADING_1 }));
children.push(p("GET /api/library/learn-later supports optional page and limit query parameters for paged mobile loading. Requests without these parameters retain the existing full-list response."));
children.push(p("Request example", { heading: HeadingLevel.HEADING_2 }));
children.push(code("GET /api/library/learn-later?q=network&type=resource&page=2&limit=20"));
children.push(p("Response example", { heading: HeadingLevel.HEADING_2 }));
children.push(code(JSON.stringify({ items: [{ itemId: "resource#<id>", type: "resource", targetId: "<id>", title: "Networking" }], total: 37, page: 2, pages: 2, limit: 20, counts: { all: 37, resource: 12, update: 10, "study-material": 8, "question-paper": 7 } }, null, 2)));

children.push(p("Shared study materials", { heading: HeadingLevel.HEADING_1 }));
children.push(p("GET /api/sm/v1/share resolves a public study-material file or directory ID, returns the item with its complete ancestor breadcrumb, and includes the immediate children for directory items. The Android app uses this response to render its native shared-material page.", { spacing: { after: 120 } }));
children.push(p("Query parameters", { heading: HeadingLevel.HEADING_2 }));
children.push(code("file=<SMFiles id>  OR  university=<id>&college=<id>&course=<id>&semester=<id>&batch=<id>&subject=<id>"));
children.push(p("File ID takes precedence. For a folder link, the most specific supplied folder ID is resolved. Authentication is optional; shared file URLs are included so recipients can open public shared materials."));
children.push(p("Request example", { heading: HeadingLevel.HEADING_2 }));
children.push(code("GET /api/sm/v1/share?file=66b123456789012345678901"));
children.push(p("Success response example", { heading: HeadingLevel.HEADING_2 }));
children.push(code(JSON.stringify({
  success: true,
  itemType: "file",
  item: { id: "66b123456789012345678901", type: "file", name: "Computer Networks Notes.pdf", fileurl: "https://cdn.example.com/notes.pdf", sourceType: "default" },
  ancestors: [
    { id: "66b000000000000000000001", type: "university", name: "Nitte University" },
    { id: "66b000000000000000000002", type: "college", name: "NMAM Institute of Technology" },
    { id: "66b000000000000000000003", type: "course", name: "MCA" },
    { id: "66b000000000000000000004", type: "semester", name: "Semester 1" },
    { id: "66b000000000000000000005", type: "batch", name: "Batch 2025-2027" },
    { id: "66b000000000000000000006", type: "subject", name: "Computer Networks" },
  ],
  children: [],
}, null, 2)));
children.push(p("Errors: 400 missing or invalid IDs; 404 shared item not found; 500 unexpected server failure."));

children.push(p("Question paper viewer queries", { heading: HeadingLevel.HEADING_1 }));
children.push(p("GET /api/qp/v1/images returns question-paper records and populated directory metadata for the native and web viewers. Filters are combined with AND semantics, so a shared compiled or filtered URL opens the exact matching pages in the app. Authentication is optional; authenticated responses include imageUrls, while public responses include pageCount without exposing image URLs."));
children.push(p("Supported query parameters", { heading: HeadingLevel.HEADING_2 }));
children.push(code("subjectId=<QP subject id>\nsubjectName=<exact subject name; case insensitive>\nuniversityId=<QP university id>\ncollegeId=<QP college id>\ncourseId=<QP course id>\nsemesterId=<QP semester id>\nbatchId=<QP batch id>\nexamTypeId=<QP exam type id>\npage=1\nlimit=100"));
children.push(p("Each directory identifier may be combined with the others. subjectId or subjectName is additionally constrained by any supplied university, college, course, and semester values. Results can also be constrained by batch and exam type. Invalid MongoDB IDs return 400."));
children.push(p("Request examples", { heading: HeadingLevel.HEADING_2 }));
children.push(code("GET /api/qp/v1/images?collegeId=<college>&courseId=<course>&semesterId=<semester>&batchId=<batch>&examTypeId=<examType>&limit=100\nGET /api/qp/v1/images?subjectId=<subject>&universityId=<university>&collegeId=<college>&courseId=<course>&semesterId=<semester>&batchId=<batch>&limit=100\nGET /api/qp/v1/images?subjectId=<subject>&limit=100"));
children.push(p("Authenticated success response example", { heading: HeadingLevel.HEADING_2 }));
children.push(code(JSON.stringify({
  success: true,
  pagination: { total: 1, page: 1, limit: 100, totalPages: 1 },
  data: [{
    _id: "<question-paper-record-id>",
    subject: { _id: "<subject-id>", name: "Generative AI", course: { _id: "<course-id>", name: "MCA" }, semester: { _id: "<semester-id>", semesterNumber: 3 } },
    college: { _id: "<college-id>", name: "NMAMIT", university: { _id: "<university-id>", name: "Nitte University" } },
    batch: { _id: "<batch-id>", startYear: "2025", endYear: "2027" },
    examtype: { _id: "<exam-type-id>", name: "MSE 2" },
    imageUrls: ["https://cdn.example.com/question-paper-page-1.jpg"],
  }],
}, null, 2)));
children.push(p("No matches return success=true with an empty data array and total=0. Errors: 400 invalid identifier; 500 unexpected database failure."));

children.push(p("Push Notifications", { heading: HeadingLevel.HEADING_1 }));
children.push(p("All notification endpoints use the authenticated Learnix Bearer token. Send, test, schedule, cancel and history require the admin or superadmin role. Notification requests disable shared caching. FCM acceptance is not confirmed device delivery."));
children.push(p("Register this signed-in Android device", { heading: HeadingLevel.HEADING_2 }));
children.push(code("POST /api/notifications/register-token\n{ \"token\": \"<FCM device token>\", \"deviceId\": \"<Learnix device id>\", \"topicOptIn\": true }\n200 { \"success\": true, \"registered\": true, \"topicOptIn\": true }"));
children.push(p("Send a broadcast or user-targeted notification", { heading: HeadingLevel.HEADING_2 }));
children.push(code("POST /api/admin/notifications/send\n{ \"title\": \"Exam update\", \"message\": \"New materials are available.\", \"imageUrl\": \"\", \"destination\": \"https://www.learnixweb.duckdns.org/materials\", \"audience\": \"all\", \"idempotencyKey\": \"<unique request id>\" }\n200 { \"success\": true, \"item\": { \"status\": \"sent\", \"successCount\": 1, \"failureCount\": 0 }, \"delivery\": \"FCM accepted; device delivery is not confirmed.\" }"));
children.push(p("Test, schedule, history and cancellation", { heading: HeadingLevel.HEADING_2 }));
children.push(code("POST /api/admin/notifications/test  { \"title\": \"Test\", \"message\": \"Check this device\" }\nPOST /api/admin/notifications/schedule  { \"title\": \"Exam update\", \"message\": \"New materials are available.\", \"audience\": \"all\", \"scheduledAt\": \"2030-01-01T09:00:00.000Z\" }\nGET /api/admin/notifications/history?page=1&limit=20&search=exam\nDELETE /api/admin/notifications/schedule/<notification-id>"));
children.push(p("The backend uses MongoDB for durable schedule and history records. The scheduler atomically claims pending jobs so only one backend process sends each scheduled record. Set FIREBASE_PROJECT_ID to the Android google-services.json project and provide Application Default Credentials for that project."));
children.push(p("For update publishing, an admin may add the multipart field notifyUsers=true to POST /api/updates/upload. The server sends one idempotent public broadcast only after the update is saved. Updates and ordinary edits do not notify automatically unless this field is explicitly enabled by an administrator."));

children.push(p("Endpoint inventory", { heading: HeadingLevel.HEADING_1 }));
children.push(p("The following inventory is extracted from route declarations each time this document is generated. Request and response schemas for non-auth feature routes are defined by their corresponding controllers and services in the source file column."));
const rows = [new TableRow({ children: ["Method", "Endpoint", "Source"].map(cell) })];
for (const route of routes) rows.push(new TableRow({ children: [route.method, route.path, route.source].map(cell) }));
children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [1500, 3700, 4100] }));
children.push(p("Health and WebSocket", { heading: HeadingLevel.HEADING_1 }));
children.push(p("GET /health returns service/database status and a timestamp. WebSocket upload routes listed above are HTTP informational probes; the data channel uses the WebSocket protocol."));

const doc = new Document({
  styles: { paragraphStyles: [{ id: "Code", name: "Code", basedOn: "Normal", run: { font: "Consolas", size: 18, color: "243247" }, paragraph: { spacing: { before: 80, after: 120 }, shading: { fill: "F2F5F9" }, indent: { left: 180, right: 100 } } }] },
  sections: [{ properties: {}, children }],
});
await fs.writeFile(output, await Packer.toBuffer(doc));
console.log(`Generated ${path.basename(output)} with ${routes.length} route declarations.`);

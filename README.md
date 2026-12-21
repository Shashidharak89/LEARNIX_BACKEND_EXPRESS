# Learnix Backend Express

Backend RESTful API service built with Node.js and Express 5 for the **Learnix** application platform.

---

## 🚀 Features

- **Express 5 API Server**: Built on the latest Express.js version for high-performance HTTP routing.
- **Modular Architecture**: Designed for easy scalability, separation of concerns, and clean route handling.
- **Environment Driven**: Configurable via `.env` files for seamless local development, testing, and production deployment.

---

## 📋 Prerequisites

Before running this project, ensure you have the following installed on your system:

- [Node.js](https://nodejs.org/) (v22.x or higher for the installed Firebase Admin SDK)
- [npm](https://www.npmjs.com/) (v9.x or higher)

---

## 🛠️ Installation & Setup

1. **Clone the repository** (if applicable):
   ```bash
   git clone <repository-url>
   cd LEARNIX_BACKEND_EXPRESS
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root directory:
   ```env
   PORT=5000
   NODE_ENV=development
   ```

---

## 💻 Available Scripts

In the project directory, you can run:

| Command | Description |
| :--- | :--- |
| `npm start` | Runs the production server (`node index.js`). |
| `npm run dev` | Runs the server in development mode using `nodemon` (if installed). |
| `npm test` | Executes test suite. |

---

## 📁 Project Structure

```text
LEARNIX_BACKEND_EXPRESS/
├── node_modules/       # Dependencies
├── .gitignore          # Git ignore configuration
├── package.json        # NPM dependencies and project scripts
├── package-lock.json   # Locked dependency tree
└── README.md           # Project documentation
```

---

## 🛣️ API Endpoints Roadmap

| Method | Endpoint | Description | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Health check endpoint | Planned |
| `POST` | `/api/auth/login` | User authentication | Planned |
| `POST` | `/api/auth/register` | User registration | Planned |
| `GET` | `/api/users/profile` | Fetch user profile | Planned |

---

## 📄 License

This project is licensed under the [ISC License](package.json).

## Push notifications (FCM)

The Android client uses the Firebase project currently configured in `app/google-services.json`: `learnix-learn-smarter`. Cloud Messaging does not use Firestore or Realtime Database rules. The backend authenticates notification administration with Learnix JWTs and admin/superadmin roles; Firebase Admin credentials remain on the server.

Configure:

```env
FIREBASE_PROJECT_ID=learnix-learn-smarter
```

On Google Cloud, enable Firebase Cloud Messaging API and attach a service account to the VM with `roles/firebasecloudmessaging.admin`. Application Default Credentials are preferred. If the VM cannot use its attached identity, set `GOOGLE_APPLICATION_CREDENTIALS` to a tightly permissioned server-only service-account file; never copy it into the Android app or repository.

The persistent schedule and history records are stored in MongoDB. The worker is started with the Express server and claims jobs atomically so PM2 restarts and multiple instances do not normally double-send a scheduled job. FCM acceptance means Google accepted the request; it does not confirm delivery to a device. Android devices register the `learnix_all_users` topic only after notification permission is granted.

After configuring the VM identity and environment, deploy with the project’s normal PM2 process name:

```bash
cd LEARNIX_BACKEND_EXPRESS
npm ci
npm run docs:api
pm2 restart <learnix-backend-process-name> --update-env
pm2 save
```

The endpoint inventory and notification request examples are regenerated into `Learnix-Express-API-Reference.docx` by `npm run docs:api` and the existing `prestart` hook.

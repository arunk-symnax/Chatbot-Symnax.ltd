# Supabase Setup, API Keys & Live Server Deployment Guide

This guide explains how to configure **Supabase**, add all API keys across the 4 folders (`dashboard-backend`, `dashboard-frontend`, `chatbot-backend`, `chatbot-frontend`), run everything locally, and start it on a live server.

---

## Step 1: Set Up Supabase (Database, Auth & Realtime)

1. Go to [https://supabase.com](https://supabase.com) and sign in / create a free account.
2. Click **New Project**:
   - Name: `symnax-laptop-support`
   - Region: Choose closest to India (e.g. **Mumbai `ap-south-1`**)
   - Save your database password somewhere safe.
3. Wait ~1–2 minutes for the project to finish provisioning.
4. Open **SQL Editor** in the left sidebar → Click **New Query**, and run the 4 files in order:
   1. `supabase/migrations/001_core_ticketing.sql`
   2. `supabase/migrations/002_chatbot_staging.sql`
   3. `supabase/migrations/003_indexes_triggers_rls.sql`
   4. `supabase/migrations/004_seed_symnax.sql`
   5. `supabase/migrations/005_service_role_permissions.sql`
5. **Create Your First IT Admin Login User (Supabase Auth):**
   - Go to **Authentication → Users** in Supabase.
   - Click **Add user → Create new user**.
   - Enter Email: `c.us@symnax.com` (matches the seeded Admin in `004_seed_symnax.sql`) and a strong password.
   - Check **Auto Confirm User** and click **Create user**.

---

## Step 2: Find Your Supabase API Keys

In your Supabase project, go to **Project Settings (gear icon) → API**:

1. **Project URL** (`https://xxxxxxxxxxxx.supabase.co`)
2. **`anon` public key** — safe for the frontend (`dashboard-frontend`)
3. **`service_role` secret key** — **ONLY for backends** (`dashboard-backend` and `chatbot-backend`). Never put this in any frontend `.env`!

---

## Step 3: Add API Keys to All 4 Folders

Copy each folder's `.env.example` to `.env` and fill in your values:

### 1. `dashboard-backend/.env`
```env
PORT=5000
NODE_ENV=development
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
CHATBOT_API_KEY=pick-a-long-random-secret-string-here
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# SMTP (e.g. Gmail App Password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-gmail@gmail.com
SMTP_PASS=your-16-char-app-password
MAIL_FROM="Symnax Analytics IT Support <c.us@symnax.com>"
SMTP_MOCK=false
```

### 2. `chatbot-backend/.env`
```env
PORT=4000
NODE_ENV=development
STAGING_MINUTES=5
FLUSH_INTERVAL_SECONDS=15
SESSION_WARN_MIN=5
SESSION_EXPIRE_MIN=15
SESSION_MAX_MIN=60

SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY

DASHBOARD_API_URL=http://localhost:5000
DASHBOARD_API_KEY=pick-a-long-random-secret-string-here   # MUST match CHATBOT_API_KEY above!

IT_FALLBACK_EMAIL=c.us@symnax.com

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-gmail@gmail.com
SMTP_PASS=your-16-char-app-password
MAIL_FROM="Symnax Analytics Chatbot Alert <c.us@symnax.com>"
SMTP_MOCK=false

CORS_ORIGINS=http://localhost:4173,http://localhost:3000
```

### 3. `dashboard-frontend/.env`
```env
VITE_API_URL=http://localhost:5000
VITE_CHATBOT_API_URL=http://localhost:4000
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

### 4. `chatbot-frontend/.env`
```env
VITE_CHATBOT_API_URL=http://localhost:4000
```

> **Tip for testing without real SMTP first:** Set `SMTP_MOCK=true` in both backend `.env` files to log emails to the terminal & `email_log` table until your SMTP credentials are ready.

---

## Step 4: Start Locally (4 Terminals)

```powershell
# Terminal 1 — Dashboard Backend (:5000)
cd "dashboard-backend"
npm run dev

# Terminal 2 — Chatbot Backend (:4000)
cd "chatbot-backend"
npm run dev

# Terminal 3 — Dashboard Frontend (:3000)
cd "dashboard-frontend"
npm run dev

# Terminal 4 — Chatbot Frontend (:4173)
cd "chatbot-frontend"
npm run dev
```

- Open Dashboard UI: `http://localhost:3000` (Log in with `c.us@symnax.com` and the password you set in Supabase Auth)
- Open Chatbot Demo Host: `http://localhost:4173` (Test with seeded Employee ID `EMP1042`, Serial `DL5420X9A1`)

### Troubleshooting dashboard sign-in

Supabase Auth verifies the email and password; the dashboard backend then checks that the
same email has an active row in `public.it_users`. If authentication succeeds but the
dashboard reports that it could not verify the IT profile, run migration
`005_service_role_permissions.sql` in the Supabase SQL Editor. It restores the backend's
table/sequence grants and ensures `it_users.auth_user_id` exists. The backend `.env` must
use the project's **service_role** key; only the frontend uses the **anon** key. Confirm
both `SUPABASE_URL` values point to the same project and check the backend logs for the
database error code if `/api/auth/me` still returns an error.

The Auth user must use the same email as an active `it_users.email` row. Migration
`004_seed_symnax.sql` creates the initial `c.us@symnax.com` admin profile; creating an
Auth user alone does not grant dashboard access. The backend health endpoint reports
`degraded` when it cannot read the application database.

---

## Step 5: Deploy & Start on Live Servers

### Option A: Cloud PaaS (Recommended — Render / Railway + Vercel / Netlify)

1. **Deploy `dashboard-backend` (Node Web Service on Render/Railway):**
   - Root directory: `dashboard-backend`
   - Build command: `npm install`
   - Start command: `npm start`
   - Env vars: Add all keys from `dashboard-backend/.env`, updating `CORS_ORIGINS` to your live Dashboard Frontend URL (e.g. `https://desk.symnax.com`).
   - Resulting URL: e.g. `https://api-desk.symnax.com`

2. **Deploy `chatbot-backend` (Node Web Service on Render/Railway):**
   - Root directory: `chatbot-backend`
   - Build command: `npm install`
   - Start command: `npm start`
   - Env vars: Set `DASHBOARD_API_URL=https://api-desk.symnax.com`, matching `DASHBOARD_API_KEY`, `STAGING_MINUTES=5`, and `CORS_ORIGINS=https://chat.symnax.com,https://www.symnax.com`.
   - Resulting URL: e.g. `https://api-chat.symnax.com`

3. **Deploy `dashboard-frontend` (Static Site on Vercel / Netlify):**
   - Root directory: `dashboard-frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Env vars:
     - `VITE_API_URL=https://api-desk.symnax.com`
     - `VITE_CHATBOT_API_URL=https://api-chat.symnax.com`
     - `VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co`
     - `VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY`

4. **Deploy `chatbot-frontend` (Static Site / CDN on Vercel / Netlify):**
   - Root directory: `chatbot-frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Env vars: `VITE_CHATBOT_API_URL=https://api-chat.symnax.com`
   - Embed on **any** live website (e.g. `www.symnax.com`) with one script tag:
     ```html
     <script
       src="https://chat.symnax.com/widget.js"
       data-api-url="https://api-chat.symnax.com"
       defer
     ></script>
     ```

### Option B: Single Ubuntu VPS with PM2 + Nginx

1. Clone the repo to `/var/www/symnax-support`.
2. Run `npm install --omit=dev` in `dashboard-backend` and `chatbot-backend`.
3. Build both frontends (`npm run build` in `dashboard-frontend` and `chatbot-frontend`).
4. Start both backends permanently with PM2:
   ```bash
   pm2 start dashboard-backend/src/server.js --name symnax-dashboard-api
   pm2 start chatbot-backend/src/server.js --name symnax-chatbot-api
   pm2 save && pm2 startup
   ```
5. Serve `dashboard-frontend/dist` and `chatbot-frontend/dist` via Nginx with HTTPS (Certbot) and reverse-proxy `/api/` to `:5000` and `:4000`.

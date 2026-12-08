# Action Plan: Symnax Analytics — Laptop Support Chatbot & IT Ticket Dashboard

| | |
|---|---|
| **Company** | **Symnax Analytics** |
| **Authoritative Specs** | `CHATBOT BEHAVIOUR SPEC: 5-MINUTE HOLDING WINDOW` + `implementation_plan.md` + User Inline Feedback |
| **Database & Auth** | **Supabase** (Managed PostgreSQL, Supabase Auth, Supabase Realtime) |
| **Directory Layout** | 4 folders: `chatbot-frontend/`, `chatbot-backend/`, `dashboard-frontend/`, `dashboard-backend/` (+ `supabase/` migrations) |
| **Status** | Approved for Build |

---

## 1. Brand Identity & Company Details (Symnax Analytics)

All UI screens, Login page, Settings, Chatbot contact cards, Help drawers, and HTML emails use **Symnax Analytics** branding:

- **Company Name:** Symnax Analytics
- **Logo:** Symnax geometric blue emblem + `Sym` (blue) `nax` (charcoal) wordmark
- **Corporate & Legal Address:** Building No. 1, Tansen Marg, New Delhi, India
- **Business Headquarters:** 203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, Uttar Pradesh, India - 201304
- **Contact Number:** `+91 9971902001`
- **Website:** `www.symnax.com`
- **IT / Support Email:** `c.us@symnax.com`

---

## 2. Four-Folder Repository & Architecture

```text
Chatbot ticketing system/
├── ACTION_PLAN.md
├── SUPABASE_AND_LIVE_SETUP.md          # Complete Supabase key & live server guide
├── supabase/
│   └── migrations/
│       ├── 001_core_ticketing.sql      # Core application tables
│       ├── 002_chatbot_staging.sql     # chat_sessions, staged_tickets, staged_issues, pending_deliveries
│       ├── 003_indexes_triggers_rls.sql
│       ├── 004_seed_symnax.sql         # Symnax defaults, categories, sample holders
│       ├── 005_fix_grants_and_permissions.sql
│       └── 006_admin_membership_and_delivery_queue.sql
├── chatbot-frontend/                   # Shadow DOM Widget + Test Host Page (Vite / static bundle)
├── chatbot-backend/                    # Express API (:4000) — Flow Engine, 5-min Staging, Flush & Pending Delivery Retry
├── dashboard-frontend/                 # React + Vite + Tailwind (:3000) — Login, KB, Tickets, Settings, Admin Panel, Help
└── dashboard-backend/                  # Express API (:5000) — Holders, Tickets, Issue Statuses, Auth, Settings, Emails
```

### Communication & 5-Minute Holding Window Flow

1. Customer opens `chatbot-frontend` widget and selects one of **3 main menu options**:
   - `[Get details]`
   - `[Create new issue]`
   - `[Add in the existing issue]`
   *(Note: "Remove issue" is dropped per the 5-Minute Holding Window spec.)*
2. When a customer confirms `[Submit]` in **Create new issue**, `chatbot-backend` saves it to **`staged_tickets`** & **`staged_issues`** in Supabase with `expires_at = created_at + STAGING_MINUTES` (`5` min from `.env`).
3. During that fixed 5-minute window (does NOT restart on edits), the customer can use **Add in the existing issue** (via Employee ID + Laptop Serial No) to append more categories/descriptions (already-chosen categories are hidden; priority upgrades to `max(old, new)`).
4. If the customer selects **Create new issue** while an active staged request exists for the same Employee ID + Serial No, the bot offers `[Add to it]` or `[Create a separate one]`.
5. A background **Flush Job** in `chatbot-backend` runs every 15 seconds:
   - Finds `staged_tickets` where `expires_at <= NOW() AND sent = false`.
   - Calls `dashboard-backend` `POST /api/chatbot/tickets` (secured via `x-api-key`) with `idempotencyKey = staged_ticket.id`.
   - Marks `sent = true` on success.
   - **If `dashboard-backend` is unreachable** after retries: stores the ticket in Supabase `pending_deliveries` and keeps retrying until delivery succeeds. No fallback email is sent.
6. **Multiple tickets per laptop are allowed** on the dashboard (`one_open_ticket_per_laptop` index is removed). `one_active_issue_per_category` per ticket is preserved.
7. **Get details** queries `GET /api/chatbot/issues/pending?employeeId=&serial=` on `dashboard-backend` and lists every **Pending** issue grouped by ticket (plus any active staged request still inside its 5-minute window, clearly labelled).

---

## 3. Supabase Schema Highlights

- `laptop_holders`: `id`, `username`, `employee_id`, `laptop_serial_no UNIQUE`, `laptop_name`, `laptop_model`, `email`, `created_at`, `updated_at`. Unique `(employee_id, laptop_serial_no)`.
- `issue_categories`: Seeded with Battery, Charger, Screen / Display, Keyboard, Trackpad, Slow or Hanging, Software / OS, Network / WiFi, Bluetooth, Overheating / Fan, Other.
- `tickets`: `id`, `ticket_number UNIQUE` (`TKT-YYYYMMDD-XXXX`), `holder_id` (cascade/cleanup on holder delete), `employee_id`, `laptop_serial_no`, `raised_by_name`, `contact_phone`, `laptop_brand`, `laptop_model`, `priority` (`low` | `medium` | `high`), `status` (`pending` | `completed`), `idempotency_key UNIQUE`, `created_at`, `updated_at`, `completed_at`.
- `ticket_issues`: `id`, `ticket_id` (`ON DELETE CASCADE`), `category_id`, `description`, `status` (`pending` | `completed`), `created_at`, `resolved_at`, `resolved_by`.
- `staged_tickets` & `staged_issues`: Chatbot 5-minute holding tables with partial index `(employee_id, serial_no) WHERE sent = false`.
- `pending_deliveries`, `chat_sessions`, `email_log`, `ticket_activity_log`, `organization_settings`, `it_users`, and the separate `admins` membership table.

---

## 4. UI & Feature Specification (Incorporating All Inline Feedback)

### 4.1 Login Page (Supabase Auth + Symnax Analytics)
- Branded Symnax Analytics split-screen login powered by `supabase.auth.signInWithPassword`.
- Verifies the active profile against `it_users`; admin access is granted by a linked row in `admins`. Supports Forgot Password (`resetPasswordForEmail`) and the Symnax footer.

### 4.2 Sidebar & Bottom Side Panel
- **Primary Nav:** `Knowledge Base`, `Tickets`, `Settings`, plus `Admin Panel` for admins. Admins open directly on that panel after sign-in.
- **Tickets Nav Badges:** Displays **live Pending ticket count badge** AND **live Completed ticket count badge** side-by-side.
- **Bottom Side Panel (`HELP`):**
  - `User Guide` (interactive guide modal)
  - `Support` (Symnax Analytics contact info + live `dashboard-backend` / `chatbot-backend` / Supabase health check)
  - Logged-in IT user summary + Sign Out.

### 4.3 Tickets Section
- **Header & Filter Controls:**
  - `All Tickets` dropdown (`All` / `Pending` / `Completed`) + **dynamic round count badge** reflecting the exact number of tickets matching active filters & search.
  - **Extreme-right action icons** matching the reference screenshot: List View (`≡`), Grid/Card View (`⊞`), **Advanced Filter** funnel icon, and Sort icon (`⇵`), plus Search input.
  - **Advanced Filter Dropdown (Multi-Select):**
    - Multi-select **Issue Categories** (Battery, Charger, Screen / Display, Keyboard, Trackpad, Network / WiFi, Bluetooth, Software / OS, Slow or Hanging, Overheating / Fan, Other)
    - Multi-select **Priority** (Low, Medium, High)
    - Multi-select **Status** (Pending, Completed)
    - Applying filters updates the ticket list and the round count badge immediately.
- **Ticket Cards / Rows:**
  - **Left Status Ribbon & Status Indicator:**
    - **Pending:** Red dot + Pending badge + red/amber left ribbon.
    - **Completed:** **Dark green** dot + Dark green badge + Dark green left ribbon — **only shown when ALL issues inside the ticket are Completed (green)**.
  - **Priority Badge:**
    - `High`: Red
    - `Medium`: Amber
    - `Low`: **Light green**
  - **Card Fields:** Initials circle, `Employee ID`, Issue Categories, `Ticket Number`, Generated Date, `Raised by`, `Priority`, `Ticket Status`, **Email Icon** (opens Email Dialog), **Three-dots `...`** (opens Right Slide-Over Side Panel).
- **Right-Hand Slide-Over Side Panel:** Read-only ticket & issue descriptions; only per-issue status dropdown (`Pending` / `Completed`) is editable, immediately recalculating ticket status and updating live counts.

### 4.4 Knowledge Base Section
- **Overview Row (Real-Time):** **Three colourful live cards** updating in real time via Supabase Realtime & API refresh:
  1. **Pending Tickets**
  2. **Completed Tickets**
  3. **Total Holders**
- **Retractable Action Bar (between Overview Row & Table):**
  - An **"Action Bar"** toggle button opens/closes the bar smoothly.
  - Contains **icon-only buttons with hover tooltips** (showing each icon's name):
    - **Add Holder** (tooltip: `Add Holder`)
    - **Select** (tooltip: `Select Rows`) — **Rows do NOT show checkboxes by default.** Toggling Select ON changes the button's active color and reveals row checkboxes; toggling OFF hides checkboxes and clears selections.
    - **Delete** (tooltip: `Delete Selected`)
    - **Import CSV** (tooltip: `Import CSV`)
    - Debounced **Search** input.
- **Scrollable Laptop Holder Table:**
  - Columns: (Conditional Checkbox when Select is ON), `Username`, `Employee ID`, `Laptop Serial No`, `Laptop Name / Model`, `Email` (icon only), `Created Date`, `Actions`.
  - **Email Column:** Displays **only an Email icon**. Hovering over the icon reveals a tooltip with the holder's email address; **clicking the icon** immediately emails the holder's full laptop details (**Laptop Name/Brand, Model, Laptop Serial No**) to their email address.
  - **Delete Behavior:** Clicking Delete shows an explicit alert warning: *"All tickets related to this laptop holder (serial no: `<SERIAL>`) will also be deleted."* Clicking OK deletes **both** all tickets for that holder/serial AND the holder record from `laptop_holders`.

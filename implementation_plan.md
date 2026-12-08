# Implementation Plan: Laptop Support Chatbot and IT Ticket Dashboard

| | |
|---|---|
| **Version** | 1.0 (draft) |
| **Date** | 2026-12-03 |
| **Source** | `Full_plan-chatbot.docx` plus the design discussions held earlier |
| **Companion document** | `BRD_Laptop_Support_Ticketing_System.md` (requirement IDs such as FR-CB-03 refer to it) |

---

## 1. Project in one paragraph

Employees of the client's company who have been issued laptops open a **popup chatbot** (running on its own port) to report laptop problems. The chatbot is rule-based (no AI, no external language model). It checks the employee against a laptop-holder table, checks whether a ticket already exists for the laptop's serial number, collects one or more issues with a description for each, and saves everything as one ticket in the IT company's database. The IT team uses a dashboard with Knowledge Base, Tickets, Settings, and a role-protected Admin Panel to manage laptop holders, work through tickets, and manage IT user access.

The two applications are separate: a **chatbot** and a **dashboard**. They share one PostgreSQL database through the dashboard's API.

---

## 2. Decisions this plan makes (change them early if you disagree)

| # | Decision | Reason |
|---|---|---|
| D1 | **PostgreSQL** as the database | Structured, related data; partial unique indexes enforce "one open ticket per laptop"; you were already moving towards it |
| D2 | **Node.js + Express** for both backends | One language across the project, including the widget |
| D3 | **React + Vite + Tailwind CSS** for the dashboard | Side panel, scrollable table, dark mode and search are easier in a component framework |
| D4 | **Plain JavaScript widget in a Shadow DOM** for the chatbot | Embeds in any website with one script tag; styles cannot clash with the host site |
| D5 | **One ticket per laptop serial number, holding many issues** | Matches your plan: each issue has its own category, description and status; the ticket is pending until every issue is complete |
| D6 | Chatbot talks to the database **only through the dashboard API**, using an API key | The key stays on the server; the database is never exposed to the website |
| D7 | **Nodemailer** for dashboard notifications | Used for holder-added and status emails; chatbot delivery failures use Supabase `pending_deliveries`, not email |
| D8 | IT staff must **log in** to the dashboard (simple email and password) | Your plan does not mention login, but a dashboard that edits holders and tickets cannot be open to everyone. Remove if the client truly wants none |

---

## 3. Architecture

```
 Customer website                                  IT company
┌─────────────────────┐                       ┌──────────────────────────────┐
│ <script widget.js>  │                       │  Dashboard UI (React)  :3000 │
│  popup chatbot UI   │                       │   Knowledge Base | Tickets   │
└─────────┬───────────┘                       │   | Settings                 │
          │ HTTPS (JSON)                      └──────────────┬───────────────┘
          ▼                                                  │ JWT
┌─────────────────────┐   x-api-key           ┌──────────────▼───────────────┐
│ Chatbot server :4000│──────────────────────▶│ Dashboard API        :5000   │
│  flow engine        │   HTTP/JSON           │  holders, tickets, auth,     │
│  chat_sessions      │                       │  email                       │
│  pending_deliveries │                       └──────────────┬───────────────┘
└─────────────────────┘                                      │
          │ (if dashboard API is down)                       ▼
          ▼                                          ┌───────────────┐
   SMTP email to IT                                  │  PostgreSQL   │
                                                     └───────────────┘
```

| Part | Port (dev) | Owns |
|---|---|---|
| Chatbot server and widget | 4000 | Conversation flow, `chat_sessions`, retrying `pending_deliveries` queue |
| Dashboard API | 5000 | All business data, emails to employees, authentication |
| Dashboard UI | 3000 | The IT team's screens |
| PostgreSQL | 5432 | One database, `laptop_support` |

Note on your plan: it says the chatbot "sends all the package data to the database of the dashboard". This plan does that **through the dashboard API** rather than by connecting the chatbot server straight to the dashboard's tables. The result is the same, and the rules (duplicate check, status calculation) live in one place. If you prefer a direct database connection, the chatbot server can import the same data-access module, but the rules in section 6 must then be shared code.

---

## 4. Repository layout

```
laptop-support/
├── dashboard-api/
│   ├── src/
│   │   ├── server.js
│   │   ├── config/            # env, db pool, mailer
│   │   ├── routes/            # auth, holders, tickets, chatbot, stats
│   │   ├── controllers/
│   │   ├── services/          # ticketService, holderService, emailService
│   │   ├── middleware/        # auth (JWT), apiKey, validate, errorHandler, rateLimit
│   │   ├── validators/        # Zod schemas
│   │   └── utils/             # normalise serial/phone, ticket number
│   ├── db/
│   │   ├── migrations/        # 001_init.sql ...
│   │   └── seed.sql
│   ├── tests/
│   └── .env.example
├── dashboard-ui/
│   ├── src/
│   │   ├── components/        # Sidebar, TicketRow, TicketPanel, HolderTable, StatCard, Toast
│   │   ├── pages/             # KnowledgeBase, Tickets, Settings, Login
│   │   ├── api/               # fetch wrappers
│   │   ├── theme/             # light/dark handling
│   │   └── main.jsx
│   └── .env.example
├── chatbot/
│   ├── server/
│   │   ├── src/
│   │   │   ├── server.js
│   │   │   ├── flow/          # engine.js, steps/*.js (one file per flow)
│   │   │   ├── services/      # dashboardClient.js, mailer.js, sessionStore.js
│   │   │   └── utils/
│   │   ├── db/migrations/     # chat_sessions, pending_deliveries
│   │   └── .env.example
│   └── widget/
│       ├── widget.js          # bundled to /dist/widget.js
│       └── widget.css
├── docs/                      # BRD, this plan, API reference
└── docker-compose.yml         # postgres + all three services for local dev
```

---

## 5. Database design (PostgreSQL)

### 5.1 Tables

**`laptop_holders`** (the Knowledge Base table)

| Column | Type | Notes |
|---|---|---|
| id | `BIGSERIAL` PK | |
| username | `TEXT NOT NULL` | |
| employee_id | `TEXT NOT NULL` | indexed; not unique, in case one employee holds two laptops |
| laptop_serial_no | `TEXT NOT NULL UNIQUE` | stored trimmed and uppercase |
| email | `TEXT NOT NULL` | |
| created_at, updated_at | `TIMESTAMPTZ` | |

Unique constraint on `(employee_id, laptop_serial_no)` as well. If the client confirms one laptop per employee, make `employee_id` unique too.

**`issue_categories`** (editable list, so the client can add one without code changes)

| Column | Type |
|---|---|
| id | `SERIAL` PK |
| code | `TEXT UNIQUE` (e.g. `battery`) |
| label | `TEXT` (e.g. "Battery") |
| is_active | `BOOLEAN` |
| sort_order | `INT` |

Seed: Battery, Charger, Screen/Display, Keyboard/Touchpad, Slow or Hanging, Software/OS, Network/WiFi, Overheating/Fan, Other.

**`tickets`**

| Column | Type | Notes |
|---|---|---|
| id | `BIGSERIAL` PK | |
| ticket_number | `TEXT UNIQUE` | `TKT-20261203-0001`, from a sequence |
| holder_id | `BIGINT` FK to `laptop_holders` | |
| employee_id | `TEXT` | copied for fast display |
| laptop_serial_no | `TEXT` | copied, indexed |
| raised_by_name | `TEXT` | name the customer gave |
| contact_phone | `TEXT NULL` | |
| laptop_brand, laptop_model | `TEXT NULL` | |
| priority | `TEXT CHECK (low, medium, high)` | from the severity answer |
| status | `TEXT CHECK (pending, completed, cancelled)` | calculated, see 6.2 |
| created_at, updated_at, completed_at | `TIMESTAMPTZ` | |

**`ticket_issues`**

| Column | Type | Notes |
|---|---|---|
| id | `BIGSERIAL` PK | |
| ticket_id | `BIGINT` FK, `ON DELETE CASCADE` | |
| category_id | `INT` FK to `issue_categories` | |
| description | `TEXT NOT NULL` | |
| status | `TEXT CHECK (pending, completed)` | the only field IT can edit |
| removed_at | `TIMESTAMPTZ NULL` | soft delete when the customer removes it in the chatbot |
| created_at, resolved_at | `TIMESTAMPTZ` | |
| resolved_by | `BIGINT NULL` FK to `it_users` | |

**`it_users`**: IT user profile and active state, linked to Supabase Auth. The `role` column is synchronized with admin membership.

**`admins`**: `it_user_id` (primary key and foreign key to `it_users.id`), `created_at`. Membership in this table grants admin access; a database trigger keeps it synchronized with `it_users.role`.

**`email_log`**: `id`, `type` (holder_added, status_update), `to_address`, `subject`, `ticket_id NULL`, `holder_id NULL`, `success`, `error NULL`, `sent_at`. Proves what was emailed and when.

**`chat_sessions`** (owned by the chatbot server)

| Column | Type |
|---|---|
| session_id | `UUID` PK |
| flow | `TEXT` (get_details, generate, add, remove) |
| step | `TEXT` |
| data | `JSONB` (everything collected so far, including the draft issue list) |
| retry_count | `INT` |
| created_at, last_active_at, expires_at | `TIMESTAMPTZ` |

**`pending_deliveries`** (owned by the chatbot server): tickets that could not reach the dashboard API, kept for automatic retry. Columns: `id`, `idempotency_key`, `staged_ticket_id`, `payload JSONB`, `attempts`, `last_error`, `resolved_at`, `created_at`. No email is sent for queued tickets.

### 5.2 Indexes and constraints that carry business rules

```sql
-- One open ticket per laptop serial number (drives "already raised")
CREATE UNIQUE INDEX one_open_ticket_per_laptop
  ON tickets (laptop_serial_no) WHERE status = 'pending';

-- A category can appear only once on a ticket (ignoring removed issues)
CREATE UNIQUE INDEX one_active_issue_per_category
  ON ticket_issues (ticket_id, category_id) WHERE removed_at IS NULL;

CREATE INDEX idx_holders_employee  ON laptop_holders (employee_id);
CREATE INDEX idx_tickets_employee  ON tickets (employee_id);
CREATE INDEX idx_tickets_status    ON tickets (status, created_at DESC);
CREATE INDEX idx_sessions_expires  ON chat_sessions (expires_at);

CREATE SEQUENCE ticket_seq;  -- used with the date to build ticket_number
```

The duplicate rule from earlier ("same laptop + same issue + still open") becomes: **same serial number with an open ticket**, then the chatbot offers to add to it, and the second index stops the same category being added twice.

---

## 6. Business rules to implement exactly

### 6.1 Duplicate and eligibility rules

1. An employee ID must exist in `laptop_holders`, otherwise "wrong employee ID".
2. The serial number entered must belong to that employee ID. A serial belonging to someone else is treated as "not found" (do not reveal whose laptop it is).
3. If the serial has a ticket with status `pending`, the issue is **already raised**: show its details instead of creating a new ticket.
4. When adding issues to an existing ticket, **hide categories already on that ticket** (the plan: "show all the issues except the issue which already been register").
5. In one chatbot loop, a category chosen once is not offered again.

### 6.2 Status rules

| Item | Rule |
|---|---|
| Issue status | `pending` or `completed`, changed only by IT staff on the dashboard |
| Ticket status | `completed` only when it has at least one active issue and **all** active issues are completed. Otherwise `pending` (the ribbon stays pending) |
| Ticket with no active issues left (customer removed them all) | `cancelled`, no longer counted as pending |
| Reopening an issue (completed back to pending) | Ticket returns to `pending`. If a new open ticket was created meanwhile for the same serial, block the reopen with a clear message |
| Completed issues | Cannot be removed through the chatbot |

A database trigger or one service function (`recalculateTicketStatus(ticketId)`) recalculates the ticket status after every issue change. Use one place only.

### 6.3 Priority

The chatbot asks "How serious is it?":

| Answer | Priority |
|---|---|
| I can't work at all | High |
| Partly working | Medium |
| Minor issue | Low |

When issues are added later, the ticket priority becomes the higher of the old and new values.

### 6.4 Data cleaning

Trim and uppercase serial numbers and employee IDs before any lookup or save. Store phone numbers in one format (+91xxxxxxxxxx).

---

## 7. Chatbot specification

### 7.1 Behaviour

- A floating button opens a popup chat window. On open, the bot greets and shows the main menu. Everything is buttons plus short text inputs.
- No AI: the flow engine is a fixed set of steps. Each step has a prompt, an input type (text, buttons), a validator, and a "next step" function.
- Session ID is kept in `sessionStorage`, so a refresh does not lose progress.
- Inactivity: warning after 5 minutes, session expires after 15 minutes, hard maximum 1 hour. All values in `.env`.

### 7.2 Main menu (on startup)

1. **Get details**
2. **Generate issue**
3. **Add issue in generated issues**
4. **Remove issue from generated issue**

### 7.3 Flow 1: Get details

```
Ask employee ID ──▶ exists in laptop_holders? ──no──▶ "Wrong employee ID" (retry x3, then IT contacts)
        │ yes
Ask laptop serial no ──▶ belongs to this employee? ──no──▶ "No laptop found with this serial" (retry)
        │ yes
Find ticket for this serial
   ├─ found ──▶ show: ticket no, date, priority, status, and each issue
   │            with category, description and its status
   └─ none  ──▶ "No ticket found for this laptop" + [Generate issue] [Main menu]
```

### 7.4 Flow 2: Generate issue

```
1. Employee ID ──▶ in laptop_holders? no ─▶ "Wrong employee ID" (retry x3)
2. Laptop serial no ──▶ belongs to employee? no ─▶ "Serial number not found" (retry)
3. Open ticket for this serial?
   ├─ YES ──▶ show ticket details
   │          buttons: [Add to generated issue] [Main menu]
   │          └─ Add ──▶ go to step 5 with already-registered categories hidden
   └─ NO  ──▶ step 4
4. Ask ticket details, one question at a time:
      name (pre-filled from the holder record, customer confirms or edits)
      phone (optional)
      laptop brand, model
      severity (becomes priority)
5. ISSUE LOOP
      show categories (minus already chosen) as buttons
      customer picks one ──▶ "Please describe the problem" ──▶ save to draft
      show remaining categories + a [Done, no more issues] button
      repeat until [Done] is pressed or no categories remain
6. Show summary (name, laptop, priority, each category with description)
      [Submit] [Edit] [Cancel]
7. Submit ──▶ dashboard API creates the ticket
      success ──▶ "Your issue has been registered. Ticket no: ..."
                  show IT company contacts
      failure ──▶ persist in pending_deliveries for automatic retry, show the queued success message
```

Customers must pick at least one issue before [Done] works.

### 7.5 Flow 3: Add issue in generated issues

```
Employee ID ──▶ serial no ──▶ verify (same checks as above)
Open ticket for this serial?
   ├─ NO  ──▶ "No open ticket for this laptop" + [Generate issue] [Main menu]
   └─ YES ──▶ show current issues
              ISSUE LOOP (categories already on the ticket are hidden)
              [Done] ──▶ summary ──▶ submit ──▶ issues appended to the same ticket
              confirmation + IT contacts
```

New issues start as `pending`. The ticket's `updated_at` changes so IT sees it moved up the list.

### 7.6 Flow 4: Remove issue from generated issue

```
Employee ID ──▶ serial no ──▶ verify
Open ticket? no ─▶ "Nothing to remove"
yes ──▶ list issues that are still pending (completed ones shown as locked)
        customer picks one ──▶ "Remove <category>?" [Yes] [No]
        yes ──▶ issue soft-deleted (removed_at set)
        then:  [Remove another issue] [I'm satisfied]
        repeat until [I'm satisfied] or no pending issues remain
If no active issues remain ──▶ ticket becomes "cancelled"
```

This is the loop the plan describes: "chatbot will ask it until the customer is satisfied".

### 7.7 Generic bot behaviour

| Situation | Behaviour |
|---|---|
| Unrecognised input | "Sorry, I didn't understand. Please choose one of the options." |
| Three failed ID or serial attempts | Stop and show IT contacts |
| Back to menu | Available as a button at every step |
| System error | "Something went wrong. Please try again, or contact IT: ..." |
| Brute-force protection | Rate limit lookups per session and per IP, so nobody can guess employee IDs and serials |

---

## 8. Dashboard specification

Sidebar has exactly three items: **Knowledge Base**, **Tickets**, **Settings**. The "Overview" item in the reference design is removed (as in the plan), and its page is not built. Visual reference: the DeskIt screenshots in your plan document.

### 8.1 Tickets section

**Header area**
- Title "Tickets". A dropdown labelled **All Tickets** with options **All / Pending / Completed**. A round count badge next to it changes with the selection.
- On the extreme right everything from the reference header (Company, bell, profile) and the "Raise Ticket" button is removed. Only a **search button** remains. It searches by employee ID, name or serial number.

**Ticket row** (changes from the reference design)

| Reference design | Change |
|---|---|
| Round blue icon with letter | Shows the **person's initials** |
| `#6493` | Shows the **employee ID** |
| Ticket subject text | Shows the **issue categories** (e.g. Battery, Charger) |
| Date line under the title | **Date the issue was generated** |
| Second line | **Raised by**, **Priority**, **Ticket status** |
| Chat bubble icon | **Email icon**: opens a small dialog to email the employee |
| Assignee avatars | Removed (not in the plan) |
| Three dots | Opens the side panel |

The status **ribbon** (the coloured strip at the left edge) shows the ticket status. Clicking the ribbon also opens the side panel.

**Email dialog (envelope icon)**: choose a template ("We are working on your issue" or "Your issue has been resolved") or write a custom message, preview, send. Sent from the dashboard API, recorded in `email_log`, success shown as a toast.

**Side panel (opens from the right on three dots or ribbon click)**

```
┌───────────────────────────────┐
│ <Person name>            [x]  │
│ Priority: High                │
│ Ticket status: Pending        │
│───────────────────────────────│
│ Battery                       │
│   "Laptop does not charge…"   │
│   Status: [ Pending ▼ ]       │
│ Screen                        │
│   "Flickering at the top…"    │
│   Status: [ Completed ▼ ]     │
└───────────────────────────────┘
```

- Everything is **read-only** except the per-issue status dropdown (Pending / Completed).
- Changing an issue's status saves immediately and recalculates the ticket. The ribbon stays **Pending** until every issue is Completed.
- List counts and the All/Pending/Completed badge refresh after each change.

**List behaviour**: newest first, pagination (10 per page, selectable), loading and empty states.

### 8.2 Knowledge Base section

Layout, top to bottom:

1. **Overview**: only **two colourful cards**, **Pending** and **Completed**, showing ticket counts.
2. **Action bar** between the overview and the table: **Add**, **Update**, **Delete** buttons and a **search bar** to find any record.
3. **Laptop holder table**: scrollable, with columns Username, Employee ID, Laptop Serial No, Email, and row actions.

Behaviours:
- **Add laptop holder** opens a form: username, employee ID, laptop serial no, email. On Insert the row is saved, the table refreshes, a **side pop-up** says "Laptop holder added", and an **email is sent to the holder containing their laptop serial number**.
- **Update**: edit a selected row (same form, pre-filled). Updating the serial number or email does not resend the welcome email unless IT ticks "notify holder".
- **Delete**: confirmation dialog. A holder with an open ticket cannot be deleted (show why).
- **Search**: filters by username, employee ID, serial number or email as you type (debounced, server-side).
- Validation: all four fields required, valid email, serial unique, no duplicate employee-and-serial pair.

### 8.3 Settings section

- **Light / Dark mode** toggle. Saved in `localStorage` and applied before first paint to avoid a flash. Follows the operating system on first visit.

### 8.4 Admin Panel

- Admins land on this page after signing in; the sidebar link is only visible to admins.
- Admins can add IT users, change roles, activate/deactivate accounts, and delete accounts. Changes persist to Supabase; activation also synchronizes the Supabase Auth ban state.
- The `admins` membership table is authoritative for admin authorization and is kept synchronized with `it_users.role`.

### 8.5 Login (decision D8)

Supabase Auth verifies the email and password; the backend verifies the matching active `it_users` profile and `admins` membership.

---

## 9. API design

### 9.1 Dashboard API, called by the dashboard UI (JWT)

| Method and path | Purpose |
|---|---|
| `POST /api/auth/login` | Log in |
| `GET /api/stats` | `{ pending, completed }` for the two overview cards |
| `GET /api/tickets?status=all\|pending\|completed&q=&page=&limit=` | Ticket list with total count |
| `GET /api/tickets/counts` | Counts for the dropdown badge |
| `GET /api/tickets/:id` | Ticket with issues (for the side panel) |
| `PATCH /api/tickets/:id/issues/:issueId` | Body `{ status }`, the only editable field |
| `POST /api/tickets/:id/email` | Send status email `{ template, message? }` |
| `GET /api/holders?q=&page=&limit=` | Table with search |
| `POST /api/holders` | Add holder (sends welcome email) |
| `PUT /api/holders/:id` | Update holder |
| `DELETE /api/holders/:id` | Delete holder |

### 9.2 Chatbot-facing endpoints (header `x-api-key`)

| Method and path | Purpose |
|---|---|
| `GET /api/chatbot/holders/check?employeeId=` | Does the employee exist (returns name only) |
| `GET /api/chatbot/holders/verify?employeeId=&serial=` | Does this serial belong to this employee |
| `GET /api/chatbot/tickets/open?serial=` | Open ticket details or 404 |
| `GET /api/chatbot/tickets/lookup?employeeId=&serial=` | For "Get details" |
| `POST /api/chatbot/tickets` | Create ticket with issues |
| `POST /api/chatbot/tickets/:id/issues` | Add issues |
| `DELETE /api/chatbot/tickets/:id/issues/:issueId` | Remove an issue (soft delete) |
| `GET /api/chatbot/categories` | Category list |
| `GET /api/chatbot/contacts` | IT company contact details |

Create-ticket payload:

```json
{
  "employeeId": "EMP1042",
  "serialNo": "ABC123XYZ",
  "raisedByName": "Rahul Sharma",
  "phone": "+919876543210",
  "brand": "Dell",
  "model": "Latitude 5420",
  "priority": "high",
  "issues": [
    { "categoryCode": "battery", "description": "Does not charge since Monday" },
    { "categoryCode": "screen",  "description": "Flickers at the top" }
  ],
  "idempotencyKey": "<session id>"
}
```

The `idempotencyKey` stops a retry from creating two tickets.

### 9.3 Security

- Chatbot API key lives only in the chatbot server's `.env`, never in the widget. Compare in constant time. Allow rotation.
- Helmet, CORS limited to the known origins, rate limiting, input validation (Zod) on every route, parameterised SQL only.
- Passwords hashed with bcrypt. HTTPS everywhere in production.
- Chatbot responses reveal the minimum: a wrong ID gives the same style of message for "no such employee" and "serial not yours".

### 9.4 Email and pending delivery

| Email | Sent by | When |
|---|---|---|
| Holder added (contains laptop serial no) | Dashboard API | After a holder is inserted |
| Status update (working on it / resolved / custom) | Dashboard API | IT clicks the envelope icon |

If the dashboard API cannot accept a chatbot ticket after retries, the chatbot backend persists the payload in `pending_deliveries` and automatically retries with the same idempotency key. The queue is inspectable in dashboard Settings. No fallback email is sent.

---

## 10. Build phases

Estimates assume one developer working full time. Run phases 2 to 4 and 5 to 6 in parallel if there are two.

| Phase | Work | Output | Days |
|---|---|---|---|
| **0. Setup** | Repo, folders, Docker Compose with Postgres, `.env.example` files, lint and formatting, git branches | Everything starts with one command | 1 |
| **1. Database** | Migrations for all tables, indexes, sequence; seed categories, test holders, one IT user | `npm run migrate && npm run seed` works | 2 |
| **2. Dashboard API** | Auth, holders CRUD with search, tickets list and counts, issue status update with ticket recalculation, stats | Postman collection passes | 5 |
| **3. Email service** | Nodemailer config and templates for holder-added and status-update emails | Test emails received | 2 |
| **4. Dashboard UI** | Layout and sidebar, theme switch, Knowledge Base (cards, action bar, table, forms, toast), Tickets (dropdown and badge, search, rows, side panel, email dialog), login | All screens working against the API | 8 |
| **5. Chatbot server** | Flow engine, the four flows, session store and expiry, dashboard client with API key, retry, `pending_deliveries` | Flows pass scripted tests | 6 |
| **6. Chatbot widget** | Popup button and window, message list, buttons and inputs, session persistence, inactivity warnings, accessibility | Works on a plain test page | 4 |
| **7. Integration** | End-to-end test of all four flows against the real dashboard, pending-delivery retry path, duplicate rules | UAT-ready build | 3 |
| **8. Testing and fixes** | See section 11 | Test report | 4 |
| **9. Deployment and handover** | Hosting, HTTPS, env secrets, backups, monitoring, docs, walkthrough with the client | Live system | 3 |
| **Total** | | | **about 38 working days (7 to 8 weeks)** |

With two developers working in parallel: about 4 to 5 weeks.

### Suggested order inside Phase 4 (dashboard UI)

1. App shell: sidebar with three items, routing, theme.
2. Settings (light/dark), the quickest win.
3. Knowledge Base table and forms.
4. Tickets list, dropdown, badge and search.
5. Side panel and issue status editing.
6. Email dialog.
7. Polish: empty states, errors, responsive layout.

---

## 11. Testing plan

### 11.1 Automated

| Level | Tools | What |
|---|---|---|
| Unit | Jest or Vitest | Normalisation, ticket-status calculation, priority mapping, flow step validators |
| API | Supertest | Every endpoint, auth failures, wrong API key, validation errors, duplicate-ticket race (two simultaneous creates for one serial: exactly one succeeds) |
| Flow | Scripted conversations against the chatbot server | Each of the four flows including every error branch |
| End to end | Playwright | Widget conversation creates a ticket that appears on the dashboard; IT completes the issues; ticket flips to completed |

### 11.2 Acceptance checklist taken from your plan

**Chatbot**
- [ ] Popup opens and shows the four menu options.
- [ ] Get details: valid employee ID and serial shows the ticket and every issue with its status.
- [ ] Generate issue: wrong employee ID gives the "wrong employee ID" message.
- [ ] Generate issue: serial with an open ticket shows its details and offers "add to generated issue".
- [ ] Add flow hides categories already registered.
- [ ] Issue loop asks a description for each chosen issue and stops when [Done] is pressed.
- [ ] A new ticket appears on the dashboard with all categories and descriptions.
- [ ] Add issue appends to the existing ticket.
- [ ] Remove issue repeats until the customer says they are satisfied.
- [ ] Final message includes the IT company contacts.
- [ ] Dashboard offline: ticket is stored in `pending_deliveries`, retried automatically, and the customer receives a queued confirmation.

**Dashboard: Tickets**
- [ ] Dropdown All / Pending / Completed changes the list and the number in the round badge.
- [ ] Search button on the far right; the rest of the old header is gone.
- [ ] Row shows initials, employee ID, categories, date, raised by, priority, status, email icon.
- [ ] Envelope icon emails the employee.
- [ ] Three dots and the ribbon both open the side panel.
- [ ] Panel is read-only except each issue's Pending/Completed dropdown.
- [ ] Ribbon stays Pending until every issue is Completed.

**Dashboard: Knowledge Base**
- [ ] Only the two colourful cards (Pending, Completed) appear as the overview.
- [ ] Add/Update/Delete buttons and the search bar sit between the cards and the table.
- [ ] Inserting a holder updates the table, shows the side pop-up and emails the holder their serial number.
- [ ] Table scrolls; update, delete and search work.

**Settings**
- [ ] Light and dark mode switch and persist after reload.

### 11.3 Non-functional checks

- Chatbot reply under 1 second; ticket list under 1 second for 10,000 tickets.
- Works on current Chrome, Edge, Firefox and on a phone-width screen (the widget especially).
- Keyboard-usable widget and dashboard; contrast checked in both themes.

---

## 12. Deployment

| Item | Plan |
|---|---|
| Hosting | One VPS or a PaaS (Render, Railway, AWS). Managed PostgreSQL (Neon, Supabase, RDS) |
| Process | Docker Compose or a process manager (PM2) for the three Node services |
| Web server | Nginx or the host's proxy for HTTPS and routing. Dashboard UI built as static files |
| Environments | `dev`, `staging`, `production`, each with its own database and keys |
| Widget delivery | Chatbot server serves `widget.js`; client embeds `<script src="https://chat.<domain>/widget.js" defer></script>` |
| Backups | Daily database backup, 14-day retention, one restore test before go-live |
| Monitoring | Error logging (pino), uptime check, alert when `pending_deliveries` is not empty for more than 15 minutes |
| Email | Dedicated sender address with SPF, DKIM and DMARC set on the domain |

### Environment variables (examples)

```
# dashboard-api
PORT=5000
DATABASE_URL=postgres://user:pass@localhost:5432/laptop_support
JWT_SECRET=...
CHATBOT_API_KEY=...            # the key the chatbot server presents
CORS_ORIGINS=http://localhost:3000
SMTP_HOST= SMTP_PORT= SMTP_USER= SMTP_PASS= MAIL_FROM=
IT_CONTACT_PHONE= IT_CONTACT_EMAIL= IT_WORKING_HOURS=

# chatbot server
PORT=4000
DASHBOARD_API_URL=http://localhost:5000
DASHBOARD_API_KEY=...          # same value as CHATBOT_API_KEY above
SESSION_WARN_MIN=5
SESSION_EXPIRE_MIN=15
SESSION_MAX_MIN=60
ALLOWED_ORIGINS=https://client-site.example
```

---

## 13. Risks and how this plan handles them

| Risk | Handling |
|---|---|
| Same laptop reported twice at once | Partial unique index on open tickets; chatbot treats the database error as "already raised" |
| Employees guessing other people's serial numbers | Serial must match the employee ID; rate limits; generic error text |
| Dashboard API down | Retries and persists to `pending_deliveries` for automatic replay; no email fallback |
| Customer abandons the chat | Draft lives only in the session and is deleted on expiry; no ticket is created without [Submit] |
| Ticket status goes out of step with its issues | Single recalculation function used after every issue change, with tests |
| Spam to the chatbot | Rate limiting, input length limits, optional CAPTCHA if abused |
| Personal data (names, emails, phone numbers) | HTTPS, access control on the dashboard, minimum data in chatbot replies, agreed retention period |
| Scope growth ("one more feature") | Out-of-scope list in the BRD; changes go through a change request |

---

## 14. Open questions for the client

1. Can one employee hold **more than one laptop**? (Decides whether `employee_id` is unique.)
2. Is a **dashboard login** acceptable, and how many IT users are there? (Decision D8.)
3. Should the **Raise Ticket** button be removed, since tickets come only from the chatbot? (Plan assumes yes.)
4. When an employee removes every issue, should the ticket be **cancelled** and disappear from the lists? (Plan assumes yes.)
5. Which **IT contacts** appear in the chatbot's final message (phone, email, hours, address)?
6. Is **priority** best taken from the employee's severity answer, or set by IT after review?
7. Which **website** hosts the widget, and does it need to work in languages other than English?
8. What is the **retention period** for tickets and chat sessions?
9. Do they want **ticket history** (who changed what and when)? Not in the plan; adds about 3 days.

---

## 15. Definition of done

- All acceptance items in section 11.2 pass on staging with the client's IT team watching.
- No open defects above "minor".
- Backups restored successfully once.
- Documents delivered: this plan, the BRD, an API reference, setup and deployment guide, and a one-page IT user guide.
- Walkthrough session held and the client has signed off.

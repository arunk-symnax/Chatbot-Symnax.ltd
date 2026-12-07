-- 002_chatbot_staging.sql
-- Chatbot 5-minute holding window staging & session tables

CREATE TABLE IF NOT EXISTS chat_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flow TEXT,
  step TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  retry_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS staged_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  employee_id TEXT NOT NULL,
  serial_no TEXT NOT NULL,
  raised_by_name TEXT NOT NULL,
  phone TEXT,
  brand TEXT,
  model TEXT,
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  sent BOOLEAN NOT NULL DEFAULT false,
  sent_at TIMESTAMPTZ,
  dashboard_ticket_id BIGINT,
  dashboard_ticket_number TEXT
);

CREATE TABLE IF NOT EXISTS staged_issues (
  id BIGSERIAL PRIMARY KEY,
  staged_ticket_id UUID NOT NULL REFERENCES staged_tickets(id) ON DELETE CASCADE,
  category_code TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (staged_ticket_id, category_code)
);

CREATE TABLE IF NOT EXISTS pending_deliveries (
  id BIGSERIAL PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  staged_ticket_id UUID REFERENCES staged_tickets(id) ON DELETE SET NULL,
  payload JSONB NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  emailed BOOLEAN NOT NULL DEFAULT false,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

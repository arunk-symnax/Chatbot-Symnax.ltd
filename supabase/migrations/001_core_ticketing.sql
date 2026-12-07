-- 001_core_ticketing.sql
-- Core tables for Symnax Analytics IT Ticketing Dashboard

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS organization_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'Symnax Analytics',
  tagline TEXT NOT NULL DEFAULT 'Intelligent Analytics & Enterprise IT Operations',
  corporate_address TEXT NOT NULL DEFAULT 'Building No. 1, Tansen Marg, New Delhi, India',
  hq_address TEXT NOT NULL DEFAULT '203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, Uttar Pradesh, India - 201304',
  contact_phone TEXT NOT NULL DEFAULT '+91 9971902001',
  website TEXT NOT NULL DEFAULT 'www.symnax.com',
  support_email TEXT NOT NULL DEFAULT 'c.us@symnax.com',
  working_hours TEXT NOT NULL DEFAULT 'Mon to Sat, 9:30 AM to 6:30 PM IST',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS it_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('admin', 'agent')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS laptop_holders (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  laptop_serial_no TEXT NOT NULL UNIQUE,
  laptop_name TEXT NOT NULL DEFAULT 'Dell Latitude',
  laptop_model TEXT NOT NULL DEFAULT '5420',
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, laptop_serial_no)
);

CREATE TABLE IF NOT EXISTS issue_categories (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE SEQUENCE IF NOT EXISTS ticket_seq START 1;

CREATE TABLE IF NOT EXISTS tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket_number TEXT NOT NULL UNIQUE,
  holder_id BIGINT REFERENCES laptop_holders(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL,
  laptop_serial_no TEXT NOT NULL,
  raised_by_name TEXT NOT NULL,
  contact_phone TEXT,
  laptop_brand TEXT,
  laptop_model TEXT,
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ticket_issues (
  id BIGSERIAL PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES issue_categories(id),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES it_users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ticket_activity_log (
  id BIGSERIAL PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('it_user', 'customer', 'system')),
  actor_name TEXT NOT NULL DEFAULT 'System',
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_log (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('holder_added', 'laptop_details', 'status_update', 'it_fallback')),
  to_address TEXT NOT NULL,
  subject TEXT NOT NULL,
  ticket_id BIGINT REFERENCES tickets(id) ON DELETE SET NULL,
  holder_id BIGINT REFERENCES laptop_holders(id) ON DELETE SET NULL,
  success BOOLEAN NOT NULL DEFAULT false,
  error TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

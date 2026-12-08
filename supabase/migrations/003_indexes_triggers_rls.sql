-- 003_indexes_triggers_rls.sql
-- Indexes, status recalculation triggers, atomic 5-min locking RPC, and RLS

-- NOTE: one_open_ticket_per_laptop is intentionally omitted per 5-Minute Holding Window spec
-- (Multiple tickets per employee & laptop serial are allowed on the dashboard.)

CREATE UNIQUE INDEX IF NOT EXISTS one_active_issue_per_category
  ON ticket_issues (ticket_id, category_id);

CREATE INDEX IF NOT EXISTS idx_holders_employee ON laptop_holders (employee_id);
CREATE INDEX IF NOT EXISTS idx_holders_serial ON laptop_holders (laptop_serial_no);
CREATE INDEX IF NOT EXISTS idx_tickets_employee ON tickets (employee_id);
CREATE INDEX IF NOT EXISTS idx_tickets_serial ON tickets (laptop_serial_no);
CREATE INDEX IF NOT EXISTS idx_tickets_status_created ON tickets (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON chat_sessions (expires_at);
CREATE INDEX IF NOT EXISTS idx_staged_active ON staged_tickets (employee_id, serial_no) WHERE sent = false;
CREATE INDEX IF NOT EXISTS idx_staged_flush ON staged_tickets (expires_at) WHERE sent = false;
CREATE INDEX IF NOT EXISTS idx_pending_deliveries_open ON pending_deliveries (created_at) WHERE resolved_at IS NULL;

-- Auto-generate ticket number helper
CREATE OR REPLACE FUNCTION next_ticket_number()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  seq_val BIGINT;
BEGIN
  seq_val := nextval('ticket_seq');
  RETURN 'TKT-' || to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD') || '-' || lpad(seq_val::TEXT, 4, '0');
END;
$$;

-- Single source of truth for ticket status recalculation:
-- Ticket becomes 'completed' ONLY when it has >= 1 issue and ALL issues are 'completed'.
CREATE OR REPLACE FUNCTION recalculate_ticket_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  target_ticket_id BIGINT;
  total_count INT;
  pending_count INT;
BEGIN
  target_ticket_id := COALESCE(NEW.ticket_id, OLD.ticket_id);

  SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'pending')
  INTO total_count, pending_count
  FROM ticket_issues
  WHERE ticket_id = target_ticket_id;

  IF total_count > 0 AND pending_count = 0 THEN
    UPDATE tickets
    SET status = 'completed',
        completed_at = COALESCE(completed_at, NOW()),
        updated_at = NOW()
    WHERE id = target_ticket_id;
  ELSE
    UPDATE tickets
    SET status = 'pending',
        completed_at = NULL,
        updated_at = NOW()
    WHERE id = target_ticket_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_recalculate_ticket_status ON ticket_issues;
CREATE TRIGGER trg_recalculate_ticket_status
AFTER INSERT OR UPDATE OR DELETE ON ticket_issues
FOR EACH ROW
EXECUTE FUNCTION recalculate_ticket_status();

-- Atomic RPC for 5-minute window: prevents race condition between customer adding issue & flush job
CREATE OR REPLACE FUNCTION append_staged_issues_atomic(
  p_staged_id UUID,
  p_priority TEXT,
  p_issues JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_ticket staged_tickets%ROWTYPE;
  v_item JSONB;
  v_priority_rank INT;
  v_new_rank INT;
  v_final_priority TEXT;
BEGIN
  SELECT * INTO v_ticket
  FROM staged_tickets
  WHERE id = p_staged_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF v_ticket.sent = true OR v_ticket.expires_at <= NOW() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;

  v_priority_rank := CASE v_ticket.priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END;
  v_new_rank := CASE p_priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END;
  v_final_priority := CASE GREATEST(v_priority_rank, v_new_rank) WHEN 3 THEN 'high' WHEN 2 THEN 'medium' ELSE 'low' END;

  UPDATE staged_tickets
  SET priority = v_final_priority
  WHERE id = p_staged_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_issues)
  LOOP
    INSERT INTO staged_issues (staged_ticket_id, category_code, description)
    VALUES (p_staged_id, v_item->>'categoryCode', v_item->>'description')
    ON CONFLICT (staged_ticket_id, category_code) DO NOTHING;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'priority', v_final_priority, 'expires_at', v_ticket.expires_at);
END;
$$;

-- Enable Row Level Security (Backends use service_role key; authenticated UI uses Supabase Realtime)
ALTER TABLE organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE it_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE laptop_holders ENABLE ROW LEVEL SECURITY;
ALTER TABLE issue_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE staged_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE staged_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE pending_deliveries ENABLE ROW LEVEL SECURITY;

-- Allow authenticated active IT users to subscribe to Realtime updates on dashboard tables
DROP POLICY IF EXISTS "Authenticated IT read tickets" ON tickets;
CREATE POLICY "Authenticated IT read tickets" ON tickets
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM it_users WHERE (auth_user_id = auth.uid() OR email = auth.jwt()->>'email') AND is_active = true));

DROP POLICY IF EXISTS "Authenticated IT read ticket_issues" ON ticket_issues;
CREATE POLICY "Authenticated IT read ticket_issues" ON ticket_issues
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM it_users WHERE (auth_user_id = auth.uid() OR email = auth.jwt()->>'email') AND is_active = true));

DROP POLICY IF EXISTS "Authenticated IT read laptop_holders" ON laptop_holders;
CREATE POLICY "Authenticated IT read laptop_holders" ON laptop_holders
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM it_users WHERE (auth_user_id = auth.uid() OR email = auth.jwt()->>'email') AND is_active = true));

-- Enable Supabase Realtime on key dashboard tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE tickets;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE ticket_issues;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE laptop_holders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Schema & table grants required by Supabase service_role and authenticated Realtime
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT ON public.tickets, public.ticket_issues, public.laptop_holders, public.it_users TO authenticated;

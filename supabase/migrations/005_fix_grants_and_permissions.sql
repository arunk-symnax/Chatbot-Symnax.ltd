-- 005_fix_grants_and_permissions.sql
-- Fixes "permission denied for table it_users (42501)" and grants full backend + realtime access

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Ensure future tables/sequences/functions also grant to service_role
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;

-- Allow authenticated IT staff UI to subscribe to Supabase Realtime & read it_users
GRANT SELECT ON public.tickets, public.ticket_issues, public.laptop_holders, public.it_users TO authenticated;

-- Allow authenticated IT users to read their own it_users row if needed
DROP POLICY IF EXISTS "Authenticated IT read it_users" ON it_users;
CREATE POLICY "Authenticated IT read it_users" ON it_users
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR lower(email) = lower(auth.jwt()->>'email'));

-- Ensure both seeded Symnax IT admins exist in it_users
INSERT INTO it_users (full_name, email, role, is_active) VALUES
  ('Symnax IT Admin', 'c.us@symnax.com', 'admin', true),
  ('Arun K', 'arun.k@symnax.com', 'admin', true)
ON CONFLICT (email) DO NOTHING;

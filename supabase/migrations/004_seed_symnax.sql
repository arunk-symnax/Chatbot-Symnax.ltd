-- 004_seed_symnax.sql
-- Seed Symnax Analytics organization defaults, issue categories, and sample laptop holders

INSERT INTO organization_settings (
  id, company_name, tagline, corporate_address, hq_address,
  contact_phone, website, support_email, working_hours, timezone
) VALUES (
  1,
  'Symnax Analytics',
  'Intelligent Analytics & Enterprise IT Operations',
  'Building No. 1, Tansen Marg, New Delhi, India',
  '203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, Uttar Pradesh, India - 201304',
  '+91 9971902001',
  'www.symnax.com',
  'c.us@symnax.com',
  'Mon to Sat, 9:30 AM to 6:30 PM IST',
  'Asia/Kolkata'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO issue_categories (code, label, is_active, sort_order) VALUES
  ('battery', 'Battery', true, 1),
  ('charger', 'Charger', true, 2),
  ('screen', 'Screen / Display', true, 3),
  ('keyboard', 'Keyboard', true, 4),
  ('trackpad', 'Trackpad', true, 5),
  ('slow', 'Slow or Hanging', true, 6),
  ('software', 'Software / OS', true, 7),
  ('network', 'Network / WiFi', true, 8),
  ('bluetooth', 'Bluetooth', true, 9),
  ('overheating', 'Overheating / Fan', true, 10),
  ('other', 'Other', true, 11)
ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order;

INSERT INTO laptop_holders (username, employee_id, laptop_serial_no, laptop_name, laptop_model, email) VALUES
  ('Rahul Sharma', 'EMP1042', 'DL5420X9A1', 'Dell Latitude', '5420', 'rahul.sharma@symnax.com'),
  ('Priya Verma', 'EMP1043', 'HP840G9B22', 'HP EliteBook', '840 G9', 'priya.verma@symnax.com'),
  ('Amit Patel', 'EMP1044', 'LNX1C9Z33', 'Lenovo ThinkPad', 'X1 Carbon', 'amit.patel@symnax.com')
ON CONFLICT (laptop_serial_no) DO NOTHING;

-- Seed initial IT Admin record (after creating the user in Supabase Auth, login matches by email)
INSERT INTO it_users (full_name, email, role, is_active) VALUES
  ('Symnax IT Admin', 'c.us@symnax.com', 'admin', true)
ON CONFLICT (email) DO NOTHING;

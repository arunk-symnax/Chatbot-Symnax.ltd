-- Keep admin membership separate from IT user profiles and remove the retired email-fallback flag.
CREATE TABLE IF NOT EXISTS admins (
  it_user_id UUID PRIMARY KEY REFERENCES it_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE admins ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE admins TO service_role;

CREATE OR REPLACE FUNCTION sync_admin_membership()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role = 'admin' THEN
    INSERT INTO admins (it_user_id)
    VALUES (NEW.id)
    ON CONFLICT (it_user_id) DO NOTHING;
  ELSE
    DELETE FROM admins WHERE it_user_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_admin_membership ON it_users;
CREATE TRIGGER trg_sync_admin_membership
AFTER INSERT OR UPDATE OF role ON it_users
FOR EACH ROW
EXECUTE FUNCTION sync_admin_membership();

REVOKE ALL ON FUNCTION sync_admin_membership() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sync_admin_membership() TO service_role;

INSERT INTO admins (it_user_id)
SELECT id FROM it_users WHERE role = 'admin'
ON CONFLICT (it_user_id) DO NOTHING;

ALTER TABLE pending_deliveries DROP COLUMN IF EXISTS emailed;

-- Track automatic resolution notifications so concurrent issue updates do not send duplicates.
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS resolution_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_email_claimed_at TIMESTAMPTZ;

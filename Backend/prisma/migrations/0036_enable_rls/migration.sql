-- Row-level security on every table in the public schema.
--
-- Supabase publishes the public schema through its Data API, reachable with the
-- project's publishable (anon) key. With RLS off, anyone holding that key could
-- read or change every workspace's contacts, conversations and messages, and
-- the dashboard flagged 32 of the 33 tables as "Unrestricted".
--
-- Nothing in this codebase reads tables through the Data API: the browser uses
-- Supabase only for Auth, and every query runs in the API through Prisma on the
-- pooler as the `postgres` role. That role owns these tables (it ran every
-- migration), and a table's owner is not held to RLS unless FORCE ROW LEVEL
-- SECURITY is set, which this migration deliberately does not do. Storage calls
-- use the secret key (service_role), which bypasses RLS as well.
--
-- So: RLS on, no policies. The `anon` and `authenticated` roles see nothing;
-- the API keeps working exactly as before.
--
-- Hand-written like every migration here and applied by `prisma migrate deploy`
-- at boot. ENABLE is idempotent, so a table that already has RLS is unchanged.
-- A table added later starts with RLS off again: its own migration must carry
-- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END
$$;

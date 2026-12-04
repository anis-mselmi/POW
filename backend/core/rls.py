"""Row level security on every public table, so Supabase's anon/authenticated API roles see nothing by default.

Django connects as the table owner, which bypasses RLS; only roles with explicit policies (pow_ml_reader) read rows.
"""

from typing import Any

from django.db import connection

ENABLE_RLS = """
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END $$;
"""


def enable_rls(**kwargs: Any) -> None:
    """post_migrate handler: enable RLS on any public table created since the last run (PostgreSQL only)."""
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute(ENABLE_RLS)

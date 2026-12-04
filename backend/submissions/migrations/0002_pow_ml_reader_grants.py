"""Read-only access for pow-ml's `pow_ml_reader` role to evaluations and evidence checks (pow-score training).

Does nothing where the role does not exist (local, CI). Reversible.
"""

from django.db import migrations

TABLES = ("submissions_evaluation", "submissions_evidencecheck")

GRANT = """
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pow_ml_reader') THEN
    {body}
  END IF;
END $$;
"""

FORWARD = "\n    ".join(
    f"GRANT SELECT ON public.{t} TO pow_ml_reader;"
    f" DROP POLICY IF EXISTS pow_ml_reader_select ON public.{t};"
    f" CREATE POLICY pow_ml_reader_select ON public.{t} FOR SELECT TO pow_ml_reader USING (true);"
    for t in TABLES
)

BACKWARD = "\n    ".join(
    f"DROP POLICY IF EXISTS pow_ml_reader_select ON public.{t}; REVOKE SELECT ON public.{t} FROM pow_ml_reader;"
    for t in TABLES
)


class Migration(migrations.Migration):
    dependencies = [("submissions", "0001_initial")]

    operations = [
        migrations.RunSQL(GRANT.format(body=FORWARD), reverse_sql=GRANT.format(body=BACKWARD)),
    ]

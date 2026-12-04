import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

pytestmark = pytest.mark.django_db(transaction=True)

TABLES = ("submissions_evaluation", "submissions_evidencecheck")


def _can_select(table: str) -> bool:
    with connection.cursor() as cursor:
        cursor.execute("SELECT has_table_privilege('pow_ml_reader', %s, 'SELECT')", [f"public.{table}"])
        return bool(cursor.fetchone()[0])


def _migrate(target: str) -> None:
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate([("submissions", target)])


def test_reader_gets_select_on_evaluations_and_evidence_and_loses_it_on_reverse() -> None:
    with connection.cursor() as cursor:
        cursor.execute(
            "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pow_ml_reader')"
            " THEN CREATE ROLE pow_ml_reader NOLOGIN; END IF; END $$;"
        )
    try:
        _migrate("0001_initial")
        assert not any(_can_select(t) for t in TABLES)
        _migrate("0002_pow_ml_reader_grants")
        assert all(_can_select(t) for t in TABLES)
    finally:
        _migrate("0002_pow_ml_reader_grants")
        with connection.cursor() as cursor:
            for table in TABLES:
                cursor.execute(f"DROP POLICY IF EXISTS pow_ml_reader_select ON public.{table}")
                cursor.execute(f"REVOKE ALL ON public.{table} FROM pow_ml_reader")
            cursor.execute("DROP ROLE IF EXISTS pow_ml_reader")

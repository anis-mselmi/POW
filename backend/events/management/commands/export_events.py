import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from events.models import Event

SCHEMA = pa.schema(
    [
        ("id", pa.string()),
        ("type", pa.string()),
        ("actor_id", pa.string()),
        ("entity_id", pa.string()),
        ("model_version", pa.string()),
        ("created_at", pa.timestamp("us", tz="UTC")),
        ("payload", pa.string()),
        ("is_synthetic", pa.bool_()),
    ]
)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Command(BaseCommand):
    help = "Export events to Parquet for pow-ml. Synthetic rows are excluded unless --include-synthetic."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--since", help="ISO-8601 timestamp; export events created at or after it")
        parser.add_argument("--out", required=True, help="Output .parquet path; manifest.json is written beside it")
        parser.add_argument(
            "--include-synthetic", action="store_true", help="Also export synthetic (seed or demo) rows"
        )

    def handle(self, *args: Any, **options: Any) -> None:
        since: datetime | None = None
        if options["since"]:
            since = parse_datetime(options["since"])
            if since is None:
                raise CommandError("--since must be an ISO-8601 timestamp")
            if timezone.is_naive(since):
                since = timezone.make_aware(since, UTC)
        queryset = Event.objects.order_by("created_at", "id")
        if since is not None:
            queryset = queryset.filter(created_at__gte=since)
        if not options["include_synthetic"]:
            queryset = queryset.filter(is_synthetic=False)
        rows = list(
            queryset.values_list(
                "id", "type", "actor_id", "entity_id", "model_version", "created_at", "payload", "is_synthetic"
            ).iterator()
        )
        columns: dict[str, list[Any]] = {name: [] for name in SCHEMA.names}
        for event_id, event_type, actor, entity, version, created, payload, synthetic in rows:
            columns["id"].append(str(event_id))
            columns["type"].append(event_type)
            columns["actor_id"].append(actor)
            columns["entity_id"].append(entity)
            columns["model_version"].append(version or None)
            columns["created_at"].append(created)
            columns["payload"].append(json.dumps(payload, sort_keys=True))
            columns["is_synthetic"].append(bool(synthetic))
        out = Path(options["out"])
        out.parent.mkdir(parents=True, exist_ok=True)
        table = pa.Table.from_pydict(columns, schema=SCHEMA)
        pq.write_table(table, out)
        manifest = {
            "file": out.name,
            "rows": len(rows),
            "synthetic_rows": sum(1 for r in rows if r[7]),
            "include_synthetic": bool(options["include_synthetic"]),
            "since": since.isoformat() if since else None,
            "sha256": _sha256(out),
            "exported_at": timezone.now().isoformat(),
        }
        (out.parent / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        self.stdout.write(
            self.style.SUCCESS(
                f"Exported {len(rows)} events to {out} (synthetic included: {manifest['include_synthetic']})."
            )
        )

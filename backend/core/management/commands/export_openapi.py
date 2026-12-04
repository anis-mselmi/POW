import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandParser

from pow.api import api


class Command(BaseCommand):
    help = "Write the API's OpenAPI schema (the source for web/src/api/schema.ts)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--output", default="../web/openapi.json")

    def handle(self, *args: Any, **options: Any) -> None:
        schema = api.get_openapi_schema()
        Path(options["output"]).write_text(json.dumps(schema, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        self.stdout.write(f"Wrote {options['output']} ({len(schema['paths'])} paths).")

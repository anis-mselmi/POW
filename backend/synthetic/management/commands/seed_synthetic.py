from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from synthetic.seed import Plan, run


class Command(BaseCommand):
    help = "Generate SYNTHETIC pilot-like data for load and pipeline testing. Never publish models from it."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--engineers", type=int, default=2000)
        parser.add_argument("--companies", type=int, default=150)
        parser.add_argument("--challenges", type=int, default=600)
        parser.add_argument("--months", type=int, default=6)
        parser.add_argument("--seed", type=int, default=0)

    def handle(self, *args: Any, **options: Any) -> None:
        for key in ("engineers", "companies", "challenges", "months"):
            if options[key] < 1:
                raise CommandError(f"--{key} must be at least 1")
        plan = Plan(
            engineers=options["engineers"],
            companies=options["companies"],
            challenges=options["challenges"],
            months=options["months"],
            seed=options["seed"],
        )
        with transaction.atomic():
            report = run(plan)
        for key, value in sorted(report.counts.items()):
            self.stdout.write(f"{key}: {value}")
        self.stdout.write(self.style.WARNING("SYNTHETIC data. Do not publish models or metrics from it."))

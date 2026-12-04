from typing import Any

from django.core.management.base import BaseCommand, CommandError

from synthetic.purge import purge


class Command(BaseCommand):
    help = "Delete all synthetic users, companies, challenges, events and their rows. Requires --confirm."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--confirm", action="store_true", help="Required. Without it nothing is deleted.")

    def handle(self, *args: Any, **options: Any) -> None:
        if not options["confirm"]:
            raise CommandError("Refusing to delete without --confirm.")
        counts = purge()
        for label, value in counts.items():
            self.stdout.write(f"{label}: {value}")
        self.stdout.write(self.style.SUCCESS("Synthetic data purged."))

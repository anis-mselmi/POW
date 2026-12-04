from typing import Any

from django.core.management import call_command
from django.core.management.base import BaseCommand

from synthetic.demo import seed


class Command(BaseCommand):
    help = "Recreate the demo accounts, companies and challenges (synthetic, is_demo). Dev and demo only."

    def handle(self, *args: Any, **options: Any) -> None:
        call_command("seed_quizzes")
        refs = seed()
        self.stdout.write(
            f"Demo seeded: {len(refs.users)} accounts, {len(refs.companies)} companies, "
            f"{len(refs.challenges)} challenges. All demo rows are synthetic."
        )

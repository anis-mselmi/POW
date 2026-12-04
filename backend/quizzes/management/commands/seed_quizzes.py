import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand
from django.db import transaction

from quizzes.models import Question, QuizBank

FIXTURE = Path(__file__).resolve().parents[2] / "fixtures" / "quiz_banks.json"

# Placeholder difficulty per question until the owner sets real values (see docs/V2_PLAN.md).
DIFFICULTY_BY_TYPE = {"single": 2, "multiple": 3, "code": 4}


class Command(BaseCommand):
    help = "Load the 9 qualification quiz banks (idempotent)."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--file", default=str(FIXTURE))

    def handle(self, *args: Any, **options: Any) -> None:
        banks = json.loads(Path(options["file"]).read_text(encoding="utf-8"))
        questions_total = 0
        with transaction.atomic():
            for bank in banks:
                QuizBank.objects.update_or_create(
                    id=bank["id"],
                    defaults={
                        "topic": bank["topic"],
                        "title": bank["title"],
                        "description": bank["description"],
                        "time_limit_seconds": bank["timeLimitSec"],
                        "passing_score": bank["passingScore"],
                        "max_attempts": bank["maxAttempts"],
                    },
                )
                for position, question in enumerate(bank["questions"], start=1):
                    Question.objects.update_or_create(
                        id=question["id"],
                        defaults={
                            "bank_id": bank["id"],
                            "position": position,
                            "type": question["type"],
                            "prompt": question["prompt"],
                            "code": question.get("code") or "",
                            "options": question["options"],
                            "correct": question["correct"],
                            "explanation": question["explanation"],
                            "skill": bank["topic"],
                            "difficulty": DIFFICULTY_BY_TYPE[question["type"]],
                        },
                    )
                    questions_total += 1
        self.stdout.write(self.style.SUCCESS(f"Loaded {len(banks)} banks and {questions_total} questions."))

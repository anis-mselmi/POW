from typing import Any

from django.core.management.base import BaseCommand

from challenges.models import Challenge
from moderation.risk import SubmissionFacts, challenge_indicators, submission_indicators
from moderation.services import challenge_facts, record_indicators
from submissions.models import Submission


class Command(BaseCommand):
    help = "Run the batch fraud rules over submissions and published challenges (idempotent)."

    def handle(self, *args: Any, **options: Any) -> None:
        submissions = list(
            Submission.objects.exclude(status=Submission.Status.DRAFT).prefetch_related("evidence_checks")
        )
        facts = [
            SubmissionFacts(
                id=str(s.pk),
                challenge_id=str(s.challenge_id),
                engineer_id=str(s.engineer_id),
                evidence_urls=tuple(u for u in [s.pr_url, s.figma_url, *(c.url for c in s.evidence_checks.all())] if u),
                explanation=s.explanation,
            )
            for s in submissions
        ]
        by_id = {s.pk: s for s in submissions}
        flagged_submissions = 0
        for submission_id, indicator in submission_indicators(facts):
            submission = by_id[int(submission_id)]
            record_indicators(
                [indicator], subject_type="submission", subject_id=submission.pk, subject_user=submission.engineer
            )
            flagged_submissions += 1

        challenges = list(Challenge.objects.filter(status=Challenge.Status.PUBLISHED).select_related("company"))
        flagged_challenges = 0
        for challenge in challenges:
            siblings = [
                challenge_facts(c)
                for c in Challenge.objects.filter(company_id=challenge.company_id).exclude(pk=challenge.pk)
            ]
            indicators = challenge_indicators(challenge_facts(challenge), siblings)
            flagged_challenges += len(
                record_indicators(
                    indicators, subject_type="challenge", subject_id=challenge.pk, subject_user=challenge.created_by
                )
            )

        self.stdout.write(
            self.style.SUCCESS(f"Submission indicators: {flagged_submissions}. Challenge flags: {flagged_challenges}.")
        )

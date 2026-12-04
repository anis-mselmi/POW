"""Batch generator for synthetic pilot-like data. Every user and event is flagged is_synthetic=True.

Writes go through the app's models and the real grading, certificate-code and predictor code paths.
Events are validated against pow_ml.events (build_event) and stored with bulk_create in chunks.
"""

import random
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from pow_ml.events import EventType
from pow_ml.rules import RulesPredictor

from accounts.models import EngineerProfile, User
from ai import adapters
from ai.services import refresh_skill_levels
from certificates.models import Certificate
from certificates.services import verification_code
from challenges.models import Application, Challenge
from companies.models import Company, CompanyMembership
from events.models import Event
from events.services import build_event
from quizzes.grading import grade
from quizzes.models import Question, QuizAnswer, QuizAttempt, QuizBank
from recruitment.models import Offer, PipelineEntry, StageChange
from submissions.models import Evaluation, EvidenceCheck, Submission
from submissions.rules import CONTRACT_DECISION, to_contract_scores

from . import generator as g
from .models import HiddenProfile

UNUSABLE_PASSWORD = make_password(None)
CHUNK = 2000
SESSIONS_PER_ENGINEER = (5, 20)
IMPRESSIONS_PER_SESSION = (10, 20)
SESSION_POOL = 40
APPLY_PER_IMPRESSION = 0.03
CERTIFICATE_CAP = 300
PIPELINE_RATIO = 0.3
SUBMISSION_RATIO = 0.85
PUBLISHED_SHARE = 0.9
QUIZ_ATTEMPTS_PER_ENGINEER = 5
HIRE_RATIO = 0.05
TECHNOLOGY_BY_TOPIC = {
    "Java": ["Java", "JUnit"],
    "Spring Boot": ["Spring Boot", "Java"],
    "Python": ["Python", "Django"],
    "React": ["React", "TypeScript"],
    "TypeScript": ["TypeScript", "Node.js"],
    "SQL": ["PostgreSQL", "SQL"],
    "Git": ["Git", "GitHub Actions"],
    "Machine Learning": ["Python", "PyTorch"],
    "UX & Design": ["Figma", "Design Systems"],
}


@dataclass
class Plan:
    engineers: int = 2000
    companies: int = 150
    challenges: int = 600
    months: int = 6
    seed: int = 0


@dataclass
class Session:
    """One synthetic /matches list: its id, when it was opened, and the challenges shown, best first."""

    id: str
    opened_at: datetime
    shown: list[Challenge]


@dataclass
class Report:
    counts: dict[str, int] = field(default_factory=dict)

    def add(self, key: str, value: int) -> None:
        self.counts[key] = self.counts.get(key, 0) + value


def _chunks(items: list[Any], size: int = CHUNK) -> Iterator[list[Any]]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


def _backdate(model: Any, field_name: str, pairs: list[tuple[int, datetime]]) -> None:
    """auto_now_add fields ignore explicit values on create, so they are set afterwards."""
    for chunk in _chunks(pairs):
        model.objects.bulk_update(
            [model(pk=pk, **{field_name: ts}) for pk, ts in chunk], [field_name], batch_size=CHUNK
        )


def _write_events(events: list[Event], report: Report) -> None:
    for chunk in _chunks(events):
        Event.objects.bulk_create(chunk, batch_size=CHUNK)
    report.add("events", len(events))


def run(plan: Plan) -> Report:
    rng = random.Random(plan.seed)
    report = Report()
    call_command("seed_quizzes")
    start = g.window_start(plan.months)
    banks = {
        b.topic: b
        for b in QuizBank.objects.order_by("pk").prefetch_related(
            Prefetch("questions", Question.objects.order_by("pk"))
        )
    }
    companies, activity = _create_companies(rng, plan, report)
    engineers = _create_engineers(rng, plan, report)
    challenges = _create_challenges(rng, plan, companies, activity, banks, start, report)
    sessions = _sessions(rng, engineers, challenges, start, plan, report)
    applications = _apply(rng, engineers, sessions, report)
    passed = _quizzes(rng, applications, banks, start, plan, report)
    _skills(engineers, report)
    submissions = _submissions(rng, passed, challenges, companies, start, plan, report)
    _certificates(rng, submissions, start, plan, report)
    _pipeline(rng, passed, challenges, start, plan, report)
    return report


def _create_companies(rng: random.Random, plan: Plan, report: Report) -> tuple[list[Company], list[float]]:
    owner_group = Group.objects.get(name="company")
    reviewer_group = Group.objects.get(name="reviewer")
    activity = g.company_activity(rng, plan.companies)
    owners = [
        User(
            email=f"synthetic-owner-{i}@synthetic.invalid",
            name=g.person(rng).full_name,
            is_synthetic=True,
            password=UNUSABLE_PASSWORD,
        )
        for i in range(plan.companies)
    ]
    with transaction.atomic():
        User.objects.bulk_create(owners, batch_size=CHUNK)
        User.groups.through.objects.bulk_create(
            [User.groups.through(user_id=o.pk, group_id=owner_group.pk) for o in owners]
        )
        companies = [
            Company(
                owner=o,
                legal_name=f"Synthetic Co {i:03d}",
                normalized_name=f"synthetic co {i:03d}",
                country="TN" if i % 3 == 0 else "FR",
                website=f"https://synthetic-{i:03d}.invalid",
                website_domain=f"synthetic-{i:03d}.invalid",
                email_domain=f"synthetic-{i:03d}.invalid",
                address="Synthetic address",
                representative_name=o.name,
                representative_role="CTO",
                status=Company.Status.VERIFIED,
                verified_at=timezone.now(),
            )
            for i, o in enumerate(owners)
        ]
        Company.objects.bulk_create(companies, batch_size=CHUNK)
        reviewers = [
            User(
                email=f"synthetic-reviewer-{c.pk}-{k}@synthetic.invalid",
                name=g.person(rng).full_name,
                is_synthetic=True,
                password=UNUSABLE_PASSWORD,
            )
            for c in companies
            for k in range(2)
        ]
        User.objects.bulk_create(reviewers, batch_size=CHUNK)
        User.groups.through.objects.bulk_create(
            [User.groups.through(user_id=r.pk, group_id=reviewer_group.pk) for r in reviewers]
        )
        CompanyMembership.objects.bulk_create(
            [
                CompanyMembership(company=companies[i // 2], user=r, role=CompanyMembership.Role.REVIEWER)
                for i, r in enumerate(reviewers)
            ]
        )
    report.add("users", len(owners) + len(reviewers))
    report.add("companies", len(companies))
    return companies, activity


def _create_engineers(rng: random.Random, plan: Plan, report: Report) -> list[User]:
    group = Group.objects.get(name="engineer")
    users = [
        User(
            email=f"synthetic-eng-{i}@synthetic.invalid",
            name=g.person(rng).full_name,
            is_synthetic=True,
            password=UNUSABLE_PASSWORD,
        )
        for i in range(plan.engineers)
    ]
    with transaction.atomic():
        User.objects.bulk_create(users, batch_size=CHUNK)
        User.groups.through.objects.bulk_create([User.groups.through(user_id=u.pk, group_id=group.pk) for u in users])
        profiles, hidden = [], []
        for user in users:
            field_pref = rng.choice(g.FIELDS)
            difficulty = rng.choice(["beginner", "intermediate", "advanced", "expert"])
            hours = rng.choice([5, 10, 15, 20, 30, 40])
            true_skills = {topic: round(rng.gauss(0.0, 1.0), 3) for topic in g.TOPICS}
            profiles.append(
                EngineerProfile(
                    user=user,
                    headline="Synthetic engineer",
                    specialization=field_pref,
                    availability="open-to-work",
                    availability_hours_per_week=hours,
                    preferred_difficulty=difficulty,
                    interests=[field_pref],
                )
            )
            hidden.append(
                HiddenProfile(
                    user=user,
                    true_skills=true_skills,
                    field_pref=field_pref,
                    difficulty_pref={"beginner": 1, "intermediate": 2, "advanced": 3, "expert": 4}[difficulty],
                )
            )
        EngineerProfile.objects.bulk_create(profiles, batch_size=CHUNK)
        HiddenProfile.objects.bulk_create(hidden, batch_size=CHUNK)
    report.add("users", len(users))
    report.add("engineers", len(users))
    return users


def _create_challenges(
    rng: random.Random,
    plan: Plan,
    companies: list[Company],
    weights: list[float],
    banks: dict[str, QuizBank],
    start: datetime,
    report: Report,
) -> list[Challenge]:
    rows: list[Challenge] = []
    stamps: list[tuple[int, datetime]] = []
    topics = list(banks)
    now = timezone.now()
    for _ in range(plan.challenges):
        company = rng.choices(companies, weights=weights, k=1)[0]
        topic = rng.choice(topics)
        techs = TECHNOLOGY_BY_TOPIC[topic]
        created = g.sample_timestamp(rng, start, plan.months)
        deadline = created + timedelta(days=rng.randint(14, 60))
        rows.append(
            Challenge(
                company=company,
                created_by=company.owner,
                title=f"Synthetic challenge {topic} #{len(rows)}",
                summary=f"Build a scoped {topic} component for a synthetic workload.",
                description=f"Synthetic description for {topic} work. Generated for load and pipeline testing only.",
                field=rng.choice(g.FIELDS),
                category=rng.choice(["hiring", "paid", "open-source"]),
                difficulty=rng.choice(["beginner", "intermediate", "advanced", "expert"]),
                technologies=techs,
                estimated_hours=rng.choice([8, 12, 20, 30]),
                max_effort_hours=rng.choice([10, 16, 24, 40]),
                compensation_type="paid",
                compensation_amount=rng.choice([300, 500, 800]),
                compensation_currency="EUR",
                deadline=deadline,
                quiz=banks[topic],
                recruitment_opportunity=rng.random() < 0.2,
                status=Challenge.Status.PUBLISHED
                if deadline > now or rng.random() < 0.5
                else Challenge.Status.ARCHIVED,
            )
        )
    with transaction.atomic():
        Challenge.objects.bulk_create(rows, batch_size=CHUNK)
    for row in rows:
        stamps.append((row.pk, g.sample_timestamp(rng, start, plan.months)))
    _backdate(Challenge, "created_at", stamps)
    report.add("challenges", len(rows))
    return rows


def _apply(
    rng: random.Random,
    engineers: list[User],
    sessions: dict[int, list[Session]],
    report: Report,
) -> list[Application]:
    """Applications come from impressions: an engineer applies to a challenge shown in one of their sessions, shortly
    after that session opened, and the application keeps the session id."""
    hidden = {h.user_id: h for h in HiddenProfile.objects.all()}
    now = timezone.now()
    rows: list[Application] = []
    seen: set[tuple[int, int]] = set()
    stamp_of: dict[int, datetime] = {}
    for engineer in engineers:
        profile = hidden[engineer.pk]
        for session in sessions.get(engineer.pk, []):
            for challenge in session.shown:
                if (engineer.pk, challenge.pk) in seen or rng.random() >= APPLY_PER_IMPRESSION:
                    continue
                overlap = len(set(challenge.technologies) & set(TECHNOLOGY_BY_TOPIC.get(challenge.quiz.topic, []))) / 2
                if g.match_quality(rng, profile.field_pref, challenge.field, overlap) <= 0.45:
                    continue
                seen.add((engineer.pk, challenge.pk))
                rows.append(
                    Application(
                        challenge=challenge,
                        engineer=engineer,
                        status=Application.Status.APPLIED,
                        motivation="",
                        source_session_id=uuid.UUID(session.id),
                    )
                )
                stamp_of[len(rows) - 1] = min(session.opened_at + timedelta(minutes=rng.randint(1, 24 * 60)), now)
    with transaction.atomic():
        Application.objects.bulk_create(rows, batch_size=CHUNK)
    stamps = [(row.pk, stamp_of[index]) for index, row in enumerate(rows)]
    _backdate(Application, "applied_at", stamps)
    for row, (_, ts) in zip(rows, stamps, strict=True):
        row.applied_at = ts
    _write_events(
        [
            build_event(
                EventType.APPLIED,
                actor_id=str(row.engineer_id),
                entity_id=str(row.challenge_id),
                payload={"challenge_id": str(row.challenge_id)},
                created_at=row.applied_at,
                is_synthetic=True,
            )
            for row in rows
        ],
        report,
    )
    report.add("applications", len(rows))
    return rows


def _quizzes(
    rng: random.Random,
    applications: list[Application],
    banks: dict[str, QuizBank],
    start: datetime,
    plan: Plan,
    report: Report,
) -> list[Application]:
    hidden = {h.user_id: h for h in HiddenProfile.objects.all()}
    question_cache: dict[str, list[Question]] = {topic: list(bank.questions.all()) for topic, bank in banks.items()}
    attempts: list[QuizAttempt] = []
    answer_plan: list[tuple[QuizAttempt, Question, bool]] = []
    passed_apps: list[Application] = []
    by_key = {(a.challenge_id, a.engineer_id): a for a in applications}
    budget = plan.engineers * QUIZ_ATTEMPTS_PER_ENGINEER
    for application in applications:
        if len(attempts) >= budget:
            break
        bank = application.challenge.quiz
        theta = hidden[application.engineer_id].true_skills[bank.topic]
        started = application.applied_at + timedelta(hours=rng.randint(1, 72))
        attempt = QuizAttempt(
            challenge=application.challenge,
            bank=bank,
            engineer=application.engineer,
            started_at=started,
            deadline_at=started + timedelta(seconds=bank.time_limit_seconds),
            submitted_at=started + timedelta(minutes=rng.randint(3, 8)),
        )
        attempts.append(attempt)
        for question in question_cache[bank.topic]:
            answer_plan.append((attempt, question, rng.random() < g.p_correct(theta, question.difficulty)))
    with transaction.atomic():
        QuizAttempt.objects.bulk_create(attempts, batch_size=CHUNK)
    grouped: dict[int, list[tuple[Question, bool]]] = {}
    for attempt, question, correct in answer_plan:
        grouped.setdefault(attempt.pk, []).append((question, correct))
    answers: list[QuizAnswer] = []
    events: list[Event] = []
    for attempt in attempts:
        items = grouped.get(attempt.pk, [])
        selected: dict[str, list[str]] = {}
        for question, correct in items:
            options = [o["id"] for o in question.options]
            pick = list(question.correct) if correct else [o for o in options if o not in question.correct][:1]
            selected[question.pk] = pick
        result = grade(((q.pk, list(q.correct)) for q, _ in items), selected, attempt.bank.passing_score)
        attempt.score = result.score
        attempt.correct_count = result.correct_count
        attempt.total = result.total
        attempt.passed = result.passed
        for question, correct in items:
            answers.append(
                QuizAnswer(
                    attempt=attempt,
                    question=question,
                    selected=selected[question.pk],
                    correct=correct,
                    time_ms=rng.randint(4000, 90000),
                )
            )
            events.append(
                build_event(
                    EventType.QUIZ_ANSWER,
                    actor_id=str(attempt.engineer_id),
                    entity_id=str(attempt.pk),
                    payload={
                        "question_id": question.pk,
                        "skill": question.skill,
                        "difficulty": question.difficulty,
                        "correct": correct,
                        "time_ms": answers[-1].time_ms,
                    },
                    created_at=attempt.started_at,
                    is_synthetic=True,
                )
            )
        events.append(
            build_event(
                EventType.QUIZ_COMPLETED,
                actor_id=str(attempt.engineer_id),
                entity_id=str(attempt.pk),
                payload={
                    "quiz_id": attempt.bank_id,
                    "questions": result.total,
                    "pass_rate": result.correct_count / result.total if result.total else 0.0,
                },
                created_at=attempt.submitted_at,
                is_synthetic=True,
            )
        )
        if attempt.passed:
            passed_apps.append(by_key[(attempt.challenge_id, attempt.engineer_id)])
    with transaction.atomic():
        for chunk in _chunks(answers):
            QuizAnswer.objects.bulk_create(chunk, batch_size=CHUNK)
        QuizAttempt.objects.bulk_update(attempts, ["score", "correct_count", "total", "passed"], batch_size=CHUNK)
    _write_events(events, report)
    report.add("quiz_attempts", len(attempts))
    report.add("quiz_answers", len(answers))
    return passed_apps


def _skills(engineers: list[User], report: Report) -> None:
    for engineer in engineers:
        if QuizAnswer.objects.filter(attempt__engineer=engineer).exists():
            refresh_skill_levels(engineer)
    report.add("skill_refresh_runs", len(engineers))


def _sessions(
    rng: random.Random, engineers: list[User], challenges: list[Challenge], start: datetime, plan: Plan, report: Report
) -> dict[int, list[Session]]:
    """Each engineer opens several /matches lists over the window. Each list is a random 10-20 subset of the top
    ranked challenges, logged as match impressions that share one session_id. Returns the lists per engineer."""
    predictor = RulesPredictor()
    published = [c for c in challenges if c.status == Challenge.Status.PUBLISHED]
    inputs = [adapters.challenge_to_ai(c) for c in published]
    by_key = {str(c.pk): c for c in published}
    order = {str(c.pk): index for index, c in enumerate(published)}
    sessions: dict[int, list[Session]] = {}
    events: list[Event] = []
    for engineer in engineers:
        try:
            engineer_in = adapters.engineer_to_ai(engineer)
        except adapters.AvailabilityMissing:
            continue
        ranked = predictor.rank(engineer_in, inputs)
        scored = [item for item in ranked.items if item.features is not None]
        pool = sorted(scored, key=lambda item: (-item.score, order[item.id]))[:SESSION_POOL]
        mine: list[Session] = []
        for _ in range(rng.randint(*SESSIONS_PER_ENGINEER)):
            size = min(len(pool), rng.randint(*IMPRESSIONS_PER_SESSION))
            chosen = sorted(rng.sample(pool, k=size), key=lambda item: (-item.score, order[item.id]))
            session_id = str(uuid.UUID(int=rng.getrandbits(128), version=4))
            opened_at = g.sample_timestamp(rng, start, plan.months)
            for position, item in enumerate(chosen):
                challenge = by_key[item.id]
                events.append(
                    build_event(
                        EventType.MATCH_IMPRESSION,
                        actor_id=str(engineer.pk),
                        entity_id=str(challenge.pk),
                        payload={
                            "position": position,
                            "score": item.score,
                            "source": ranked.source,
                            "model_version": ranked.model_version,
                            "feature_snapshot": item.features,
                            "session_id": session_id,
                            "surface": "engineer_matches",
                        },
                        model_version=ranked.model_version,
                        created_at=opened_at + timedelta(seconds=position),
                        is_synthetic=True,
                    )
                )
            mine.append(Session(session_id, opened_at, [by_key[item.id] for item in chosen]))
        sessions[engineer.pk] = mine
        if len(events) >= CHUNK * 10:
            _write_events(events, report)
            events = []
    _write_events(events, report)
    report.add("match_sessions", sum(len(v) for v in sessions.values()))
    return sessions


def _submissions(
    rng: random.Random,
    passed: list[Application],
    challenges: list[Challenge],
    companies: list[Company],
    start: datetime,
    plan: Plan,
    report: Report,
) -> list[dict[str, Any]]:
    hidden = {h.user_id: h for h in HiddenProfile.objects.all()}
    reviewers_by_company: dict[int, list[User]] = {}
    for membership in CompanyMembership.objects.select_related("user").order_by("pk"):
        reviewers_by_company.setdefault(membership.company_id, []).append(membership.user)
    bias = {r.pk: rng.gauss(0.0, 0.3) for users in reviewers_by_company.values() for r in users}
    picked = [a for a in passed if rng.random() < SUBMISSION_RATIO][: plan.engineers]
    submissions: list[Submission] = []
    for application in picked:
        submissions.append(
            Submission(
                challenge=application.challenge,
                engineer=application.engineer,
                status=Submission.Status.SUBMITTED,
                pr_url=f"https://github.com/synthetic-data/repo-{application.challenge_id}/pull/{application.engineer_id}",
                explanation=f"Synthetic explanation of the {application.challenge.quiz.topic} approach for challenge {application.challenge_id}.",
                submitted_at=application.applied_at + timedelta(days=rng.randint(2, 20)),
            )
        )
    with transaction.atomic():
        Submission.objects.bulk_create(submissions, batch_size=CHUNK)
    _backdate(Submission, "created_at", [(s.pk, s.submitted_at or start) for s in submissions])
    evidence: list[EvidenceCheck] = []
    evaluations: list[Evaluation] = []
    events: list[Event] = []
    results: list[dict[str, Any]] = []
    for submission in submissions:
        quality = rng.random()
        theta = hidden[submission.engineer_id].true_skills[submission.challenge.quiz.topic]
        commits = 1 + int(quality * 9)
        evidence.append(
            EvidenceCheck(
                submission=submission,
                kind=EvidenceCheck.Kind.GITHUB_PR,
                url=submission.pr_url,
                result={"commits": {"total": commits, "byConnectedAccount": None}},
            )
        )
        reviewers = reviewers_by_company.get(submission.challenge.company_id, [])
        if not reviewers:
            continue
        reviewer = rng.choice(reviewers)
        level = g.CHALLENGE_DIFFICULTY_LEVEL[submission.challenge.difficulty]
        scores = {
            k: g.rubric_score(rng, theta, quality, bias[reviewer.pk], level)
            for k in ("correctness", "code_quality", "problem_solving", "testing", "documentation", "communication")
        }
        is_accepted = g.accepted(scores)
        decision = Evaluation.Decision.ACCEPTED if is_accepted else Evaluation.Decision.REVISION_REQUESTED
        status = Submission.Status.ACCEPTED if is_accepted else Submission.Status.REVISION_REQUESTED
        evaluated_at = (submission.submitted_at or start) + timedelta(days=rng.randint(1, 10))
        evaluations.append(
            Evaluation(
                submission=submission,
                reviewer=reviewer,
                scores=scores,
                feedback="Synthetic feedback.",
                decision=decision,
                recommend_interview=is_accepted and rng.random() < 0.5,
            )
        )
        submission.status = status
        results.append(
            {
                "submission": submission,
                "scores": scores,
                "evaluated_at": evaluated_at,
                "reviewer": reviewer,
                "accepted": is_accepted,
                "decision": decision,
            }
        )
        events.append(
            build_event(
                EventType.EVALUATION_SUBMITTED,
                actor_id=str(reviewer.pk),
                entity_id=str(submission.pk),
                payload={
                    "submission_id": str(submission.pk),
                    "final": to_contract_scores(scores),
                    "decision": CONTRACT_DECISION[decision],
                    "draft": None,
                    "overridden": False,
                },
                created_at=evaluated_at,
                is_synthetic=True,
            )
        )
        events.append(
            build_event(
                EventType.SUBMISSION_CREATED,
                actor_id=str(submission.engineer_id),
                entity_id=str(submission.pk),
                payload={"challenge_id": str(submission.challenge_id)},
                created_at=submission.submitted_at,
                is_synthetic=True,
            )
        )
    with transaction.atomic():
        EvidenceCheck.objects.bulk_create(evidence, batch_size=CHUNK)
        Evaluation.objects.bulk_create(evaluations, batch_size=CHUNK)
        Submission.objects.bulk_update(submissions, ["status"], batch_size=CHUNK)
    _backdate(Evaluation, "created_at", [(e.pk, r["evaluated_at"]) for e, r in zip(evaluations, results, strict=True)])
    _write_events(events, report)
    report.add("submissions", len(submissions))
    report.add("evaluations", len(evaluations))
    report.add("accepted", sum(1 for r in results if r["accepted"]))
    return results


def _certificates(
    rng: random.Random, results: list[dict[str, Any]], start: datetime, plan: Plan, report: Report
) -> None:
    accepted = [r for r in results if r["accepted"]][:CERTIFICATE_CAP]
    certificates: list[Certificate] = []
    events: list[Event] = []
    sequence = 401
    for row in accepted:
        submission: Submission = row["submission"]
        issued = row["evaluated_at"] + timedelta(days=1)
        public_id = f"POW-{issued.year}-{sequence:04d}"
        sequence += 1
        overall = round(sum(row["scores"].values()) / (len(row["scores"]) * 5) * 100)
        certificates.append(
            Certificate(
                submission=submission,
                engineer_id=submission.engineer_id,
                company_id=submission.challenge.company_id,
                challenge=submission.challenge,
                reviewer=row["reviewer"],
                public_id=public_id,
                challenge_title=submission.challenge.title,
                summary=submission.explanation[:240],
                technologies=list(submission.challenge.technologies),
                reviewer_name=row["reviewer"].name,
                overall_score=overall,
                verification_code=verification_code(public_id, submission.engineer_id, issued),
                issued_at=issued,
            )
        )
        events.append(
            build_event(
                EventType.CERTIFICATE_ISSUED,
                actor_id=str(row["reviewer"].pk),
                entity_id=public_id,
                payload={"certificate_id": public_id, "challenge_id": str(submission.challenge_id)},
                created_at=issued,
                is_synthetic=True,
            )
        )
    with transaction.atomic():
        Certificate.objects.bulk_create(certificates, batch_size=CHUNK)
    _write_events(events, report)
    report.add("certificates", len(certificates))


def _pipeline(
    rng: random.Random,
    passed: list[Application],
    challenges: list[Challenge],
    start: datetime,
    plan: Plan,
    report: Report,
) -> None:
    candidates = [a for a in passed if a.challenge.recruitment_opportunity]
    target = int(plan.engineers * PIPELINE_RATIO)
    entries: list[PipelineEntry] = []
    seen: set[tuple[int, int]] = set()
    for application in candidates:
        key = (application.challenge.company_id, application.engineer_id)
        if key in seen or len(entries) >= target:
            continue
        seen.add(key)
        entries.append(
            PipelineEntry(
                company_id=application.challenge.company_id,
                engineer_id=application.engineer_id,
                challenge=application.challenge,
                stage=PipelineEntry.Stage.QUALIFIED,
                notes="Synthetic pipeline entry.",
            )
        )
    with transaction.atomic():
        PipelineEntry.objects.bulk_create(entries, batch_size=CHUNK)
    _backdate(PipelineEntry, "created_at", [(e.pk, g.sample_timestamp(rng, start, plan.months)) for e in entries])
    hires = entries[: int(plan.engineers * HIRE_RATIO)]
    changes: list[StageChange] = []
    events: list[Event] = []
    offers: list[Offer] = []
    for entry in entries:
        first_at = g.sample_timestamp(rng, start, plan.months)
        changes.append(
            StageChange(entry=entry, from_stage="", to_stage=PipelineEntry.Stage.QUALIFIED, actor_name="system")
        )
        events.append(
            build_event(
                EventType.PIPELINE_STAGE_CHANGED,
                actor_id="system",
                entity_id=str(entry.pk),
                payload={"from_stage": "", "to_stage": "qualified"},
                created_at=first_at,
                is_synthetic=True,
            )
        )
    for entry in hires:
        for to_stage in ("interview", "offer", "hired"):
            changes.append(StageChange(entry=entry, from_stage="", to_stage=to_stage, actor_name="synthetic recruiter"))
        offers.append(Offer(entry=entry, created_by=entry.company.owner, note="Synthetic offer."))
        events.append(
            build_event(
                EventType.HIRED,
                actor_id=str(entry.company.owner_id),
                entity_id=str(entry.pk),
                payload={},
                is_synthetic=True,
            )
        )
    with transaction.atomic():
        StageChange.objects.bulk_create(changes, batch_size=CHUNK)
        Offer.objects.bulk_create(offers, batch_size=CHUNK)
    _backdate(StageChange, "at", [(c.pk, g.sample_timestamp(rng, start, plan.months)) for c in changes])
    _write_events(events, report)
    report.add("pipeline_entries", len(entries))
    report.add("hires", len(hires))

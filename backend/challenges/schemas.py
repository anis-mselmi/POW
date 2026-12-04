from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from ninja import Schema
from pydantic import Field

from .models import Challenge

FIELD_VALUES = tuple(Challenge.Field.values)
CATEGORY_VALUES = tuple(Challenge.Category.values)
DIFFICULTY_VALUES = tuple(Challenge.Difficulty.values)
COMPENSATION_TYPE_VALUES = tuple(Challenge.CompensationType.values)
CURRENCY_VALUES = tuple(Challenge.Currency.values)
CompensationFilterValue = Literal["any", "paid", "gte300", "gte500", "bounty"]
SortValue = Literal["newest", "deadline", "compensation", "applicants"]


class CompanyRef(Schema):
    id: int
    name: str
    verified: bool
    synthetic: bool


class CompensationOut(Schema):
    type: str
    amount: Decimal
    currency: str


class ChallengeCardOut(Schema):
    id: int
    title: str
    summary: str
    company: CompanyRef
    field: str
    category: str
    difficulty: str
    technologies: list[str]
    estimated_hours: int
    max_effort_hours: int
    compensation: CompensationOut
    deadline: datetime
    recruitment_opportunity: bool
    status: str
    applicants: int


class MilestoneOut(Schema):
    position: int
    title: str


class QuizSummaryOut(Schema):
    quiz_id: str
    topic: str
    time_limit_seconds: int
    passing_score: int
    max_attempts: int
    question_count: int


class MyStateOut(Schema):
    stage: str
    applied: bool
    application_status: str | None
    attempts: int
    passed: bool
    best_score: int | None
    attempts_remaining: int
    retake_reason: str | None
    can_apply: bool
    can_take_quiz: bool
    can_enter_workspace: bool
    is_open: bool


class ChallengeDetailOut(ChallengeCardOut):
    description: str
    requirements: list[str]
    evaluation_criteria: list[str]
    submission_instructions: list[str]
    milestones: list[MilestoneOut]
    reference_repo: str
    reference_figma: str
    quiz: QuizSummaryOut
    my_state: MyStateOut | None
    can_edit: bool


class ApplyIn(Schema):
    motivation: str = Field(default="", max_length=2000)
    session_id: UUID | None = None


class ApplyOut(Schema):
    challenge_id: int
    status: str


class SaveIn(Schema):
    saved: bool


class SaveOut(Schema):
    challenge_id: int
    saved: bool


class SavedIdsOut(Schema):
    ids: list[int]


class ChallengeListQuery(Schema):
    q: str = Field(default="", max_length=200)
    technologies: str = Field(default="", max_length=500)
    difficulty: str = Field(default="", max_length=200)
    category: str = Field(default="", max_length=200)
    compensation: CompensationFilterValue = "any"
    hiring_only: bool = False
    saved_only: bool = False
    sort: SortValue = "newest"


class ChallengeIn(Schema):
    title: str = Field(min_length=3, max_length=200)
    summary: str = Field(min_length=10, max_length=400)
    description: str = Field(min_length=10, max_length=6000)
    field: Literal[
        "Backend", "Frontend", "Full-stack", "Data & ML", "DevOps & Cloud", "Product Design", "QA & Testing", "Mobile"
    ]
    category: Literal["hiring", "paid", "open-source"]
    difficulty: Literal["beginner", "intermediate", "advanced", "expert"]
    technologies: list[str] = Field(default_factory=list, max_length=20)
    estimated_hours: int = Field(ge=0, le=1000)
    max_effort_hours: int = Field(ge=0, le=1000)
    compensation_type: Literal["paid", "unpaid", "bounty"]
    compensation_amount: Decimal = Field(default=Decimal("0"), ge=0, le=1000000)
    compensation_currency: Literal["EUR", "USD", "TND"] = "EUR"
    deadline: datetime
    quiz_id: str = Field(min_length=1, max_length=64)
    requirements: list[str] = Field(default_factory=list, max_length=30)
    evaluation_criteria: list[str] = Field(default_factory=list, max_length=30)
    submission_instructions: list[str] = Field(default_factory=list, max_length=30)
    milestones: list[str] = Field(default_factory=list, max_length=30)
    reference_repo: str = Field(default="", max_length=300)
    reference_figma: str = Field(default="", max_length=300)
    recruitment_opportunity: bool = False
    publish: bool = False


class OwnChallengeOut(Schema):
    id: int
    title: str
    status: str
    deadline: datetime
    category: str
    field: str
    difficulty: str
    technologies: list[str]
    applicants: int
    submissions: int
    updated_at: datetime


class FunnelStepOut(Schema):
    stage: str
    value: int


class ChallengeApplicantsOut(Schema):
    title: str
    applicants: int


class ActivityOut(Schema):
    at: datetime
    engineer_name: str
    text: str


class CompanyOverviewOut(Schema):
    company_name: str
    published: int
    active_applications: int
    pending_qualification: int
    in_review: int
    review_queue: int
    shortlisted: int
    open_invitations: int
    funnel: list[FunnelStepOut]
    per_challenge: list[ChallengeApplicantsOut]
    activity: list[ActivityOut]


class CompanyPublicOut(Schema):
    id: int
    name: str
    verified: bool
    synthetic: bool
    website: str
    location: str
    industry: str
    size_label: str
    description: str
    founded_year: int | None
    challenges: list[ChallengeCardOut]

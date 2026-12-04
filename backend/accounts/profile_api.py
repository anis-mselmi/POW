from typing import Literal, cast

from django.db import transaction
from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from core.errors import bad_request

from .models import EngineerProfile
from .permissions import require_roles
from .roles import Role

router = Router(tags=["engineer"])

AvailabilityValue = Literal["open-to-work", "freelance", "internship", "not-available"]
DifficultyValue = Literal["beginner", "intermediate", "advanced", "expert"]


class EngineerProfileIn(Schema):
    headline: str = Field(default="", max_length=160)
    specialization: str = Field(default="", max_length=40)
    availability: AvailabilityValue = "open-to-work"
    availability_hours_per_week: int | None = Field(default=None, ge=0, le=168)
    preferred_difficulty: DifficultyValue = "intermediate"
    interests: list[str] = Field(default_factory=list, max_length=10)


class EngineerProfileOut(EngineerProfileIn):
    user_id: int


def serialize(profile: EngineerProfile) -> EngineerProfileOut:
    return EngineerProfileOut(
        user_id=profile.user_id,
        headline=profile.headline,
        specialization=profile.specialization,
        availability=cast(AvailabilityValue, profile.availability),
        availability_hours_per_week=profile.availability_hours_per_week,
        preferred_difficulty=cast(DifficultyValue, profile.preferred_difficulty),
        interests=list(profile.interests),
    )


@router.get("/profile", response=EngineerProfileOut, summary="Current engineer profile (created on first read)")
def get_profile(request: HttpRequest) -> EngineerProfileOut:
    user = require_roles(request, [Role.ENGINEER])
    profile, _ = EngineerProfile.objects.get_or_create(user=user)
    return serialize(profile)


@router.put("/profile", response=EngineerProfileOut, summary="Update engineer profile")
def put_profile(request: HttpRequest, payload: EngineerProfileIn) -> EngineerProfileOut:
    user = require_roles(request, [Role.ENGINEER])
    if any(not item.strip() for item in payload.interests):
        raise bad_request("interests: entries cannot be blank", "validation")
    with transaction.atomic():
        profile, _ = EngineerProfile.objects.select_for_update().get_or_create(user=user)
        profile.headline = payload.headline.strip()
        profile.specialization = payload.specialization.strip()
        profile.availability = payload.availability
        profile.availability_hours_per_week = payload.availability_hours_per_week
        profile.preferred_difficulty = payload.preferred_difficulty
        profile.interests = [item.strip() for item in payload.interests]
        profile.save()
    return serialize(profile)

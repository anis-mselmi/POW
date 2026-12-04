from typing import Any

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.validators import MaxValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone


class UserManager(BaseUserManager["User"]):
    def create_user(self, email: str, name: str, password: str | None = None, **extra: Any) -> "User":
        if not email:
            raise ValueError("An email address is required")
        user = self.model(email=self.normalize_email(email).lower(), name=name, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, name: str, password: str | None = None, **extra: Any) -> "User":
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        return self.create_user(email, name, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    is_synthetic = models.BooleanField(default=False, db_index=True)
    is_demo = models.BooleanField(
        default=False, help_text="Seeded demo account (seed_demo). Always synthetic; quick login in dev only."
    )
    email_verified_at = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        constraints = [models.UniqueConstraint(Lower("email"), name="accounts_user_email_ci_uq")]

    def __str__(self) -> str:
        return self.email


class EngineerProfile(models.Model):
    class Availability(models.TextChoices):
        OPEN_TO_WORK = "open-to-work"
        FREELANCE = "freelance"
        INTERNSHIP = "internship"
        NOT_AVAILABLE = "not-available"

    class Difficulty(models.TextChoices):
        BEGINNER = "beginner"
        INTERMEDIATE = "intermediate"
        ADVANCED = "advanced"
        EXPERT = "expert"

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="engineer_profile")
    headline = models.CharField(max_length=160, blank=True, default="")
    specialization = models.CharField(max_length=40, blank=True, default="")
    availability = models.CharField(max_length=20, choices=Availability.choices, default=Availability.OPEN_TO_WORK)
    availability_hours_per_week = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MaxValueValidator(168)],
        help_text="Weekly hours the engineer can give to challenges (0-168).",
    )
    preferred_difficulty = models.CharField(max_length=20, choices=Difficulty.choices, default=Difficulty.INTERMEDIATE)
    interests = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"Engineer profile of {self.user.email}"

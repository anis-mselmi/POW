from django.conf import settings
from django.db import models


class Provider(models.TextChoices):
    GITHUB = "github", "GitHub"
    FIGMA = "figma", "Figma"
    LINKEDIN = "linkedin", "LinkedIn"


class ConnectedAccount(models.Model):
    """An engineer's OAuth link to a provider. Tokens live in OAuthToken, encrypted."""

    class Status(models.TextChoices):
        CONNECTED = "connected"
        EXPIRED = "expired"
        REVOKED = "revoked"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="connected_accounts")
    provider = models.CharField(max_length=16, choices=Provider.choices)
    provider_user_id = models.CharField(max_length=128)
    username = models.CharField(max_length=128, blank=True)
    display_name = models.CharField(max_length=200, blank=True)
    profile_url = models.URLField(blank=True)
    scopes = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.CONNECTED)
    metadata = models.JSONField(default=dict, blank=True)
    connected_at = models.DateTimeField(auto_now_add=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "provider"], name="one_account_per_provider")]
        indexes = [models.Index(fields=["provider", "provider_user_id"])]

    def __str__(self) -> str:
        return f"{self.provider}:{self.username or self.provider_user_id}"


class OAuthToken(models.Model):
    """Access and refresh tokens, AES-256-GCM encrypted (core.crypto) and bound to the account id."""

    account = models.OneToOneField(ConnectedAccount, on_delete=models.CASCADE, related_name="token")
    access_token_enc = models.TextField()
    refresh_token_enc = models.TextField(blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"token for account {self.account_id}"


class OAuthState(models.Model):
    """One-time state for a connect flow; only its SHA-256 is stored. The PKCE verifier is encrypted."""

    state_hash = models.CharField(max_length=64, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    provider = models.CharField(max_length=16, choices=Provider.choices)
    code_verifier_enc = models.TextField(blank=True)
    expires_at = models.DateTimeField()

    def __str__(self) -> str:
        return f"{self.provider} state for user {self.user_id}"

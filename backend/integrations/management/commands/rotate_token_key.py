"""Re-encrypt stored OAuth tokens and PKCE verifiers with the current (first) TOKEN_ENCRYPTION_KEYS entry."""

from typing import Any

from django.core.management.base import BaseCommand
from django.db import transaction

from core import crypto
from integrations.models import OAuthState, OAuthToken


def _rotate(value: str, purpose: str, current: str) -> str:
    if not value or crypto.key_id_of(value) == current:
        return value
    return crypto.encrypt(crypto.decrypt(value, purpose), purpose)


class Command(BaseCommand):
    help = "Re-encrypt OAuth secrets with the current key so older keys can be removed from TOKEN_ENCRYPTION_KEYS."

    def handle(self, *args: Any, **options: Any) -> None:
        current = crypto.current_key_id()
        tokens = states = failed = 0
        with transaction.atomic():
            for token in OAuthToken.objects.select_for_update():
                purpose = f"oauth:{token.account_id}"
                try:
                    access = _rotate(token.access_token_enc, f"{purpose}:access", current)
                    refresh = _rotate(token.refresh_token_enc, f"{purpose}:refresh", current)
                except crypto.CryptoError:
                    failed += 1
                    continue
                if (access, refresh) != (token.access_token_enc, token.refresh_token_enc):
                    token.access_token_enc, token.refresh_token_enc = access, refresh
                    token.save(update_fields=["access_token_enc", "refresh_token_enc"])
                    tokens += 1
            for state in OAuthState.objects.select_for_update().exclude(code_verifier_enc=""):
                try:
                    rotated = _rotate(state.code_verifier_enc, f"oauth-state:{state.state_hash}", current)
                except crypto.CryptoError:
                    state.delete()
                    continue
                if rotated != state.code_verifier_enc:
                    state.code_verifier_enc = rotated
                    state.save(update_fields=["code_verifier_enc"])
                    states += 1
        self.stdout.write(f"Re-encrypted {tokens} token rows and {states} pending states with key {current}.")
        if failed:
            self.stdout.write(f"{failed} token rows could not be decrypted with any configured key; reconnect needed.")

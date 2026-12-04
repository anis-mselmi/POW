import base64
from io import StringIO

import pytest
from django.core.management import call_command
from pytest_django.fixtures import Settings as SettingsWrapper

from core import crypto
from integrations.models import ConnectedAccount, OAuthToken
from integrations.providers import TokenSet
from integrations.services import store_tokens
from tests.factories import UserFactory

KEY_A = "a:" + base64.b64encode(b"A" * 32).decode()
KEY_B = "b:" + base64.b64encode(b"B" * 32).decode()


def test_round_trip_and_ciphertext_is_not_the_secret(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_A]
    sealed = crypto.encrypt("gho_secret", "oauth:1:access")
    assert "gho_secret" not in sealed
    assert crypto.key_id_of(sealed) == "a"
    assert crypto.decrypt(sealed, "oauth:1:access") == "gho_secret"
    assert crypto.encrypt("gho_secret", "oauth:1:access") != sealed


def test_purpose_is_bound_so_a_token_cannot_be_moved(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_A]
    sealed = crypto.encrypt("gho_secret", "oauth:1:access")
    with pytest.raises(crypto.CryptoError):
        crypto.decrypt(sealed, "oauth:2:access")


def test_tampering_is_detected(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_A]
    kid, nonce, body = crypto.encrypt("gho_secret", "p").split(".")
    flipped = body[:-2] + ("A" if body[-2] != "A" else "B") + body[-1]
    with pytest.raises(crypto.CryptoError):
        crypto.decrypt(f"{kid}.{nonce}.{flipped}", "p")


def test_rotation_new_key_encrypts_old_key_still_decrypts(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_A]
    old = crypto.encrypt("x", "p")
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_B, KEY_A]
    assert crypto.key_id_of(crypto.encrypt("x", "p")) == "b"
    assert crypto.decrypt(old, "p") == "x"
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_B]
    with pytest.raises(crypto.CryptoError):
        crypto.decrypt(old, "p")


@pytest.mark.parametrize("entry", ["nokey", "a:not-base64!", "a:" + base64.b64encode(b"short").decode(), "a.b:xx"])
def test_malformed_keys_are_rejected(entry: str) -> None:
    with pytest.raises(crypto.CryptoError):
        crypto.parse_keys([entry])


def test_unconfigured_keys_refuse_to_encrypt(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = []
    assert crypto.is_configured() is False
    with pytest.raises(crypto.CryptoError):
        crypto.encrypt("x", "p")


@pytest.mark.django_db
def test_rotate_token_key_re_encrypts_so_the_old_key_can_be_removed(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_A]
    user = UserFactory()
    account = ConnectedAccount.objects.create(user=user, provider="figma", provider_user_id="f1")
    store_tokens(account, TokenSet(access_token="acc", refresh_token="ref"))
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_B, KEY_A]
    out = StringIO()
    call_command("rotate_token_key", stdout=out)
    assert "Re-encrypted 1 token rows" in out.getvalue()
    settings.TOKEN_ENCRYPTION_KEYS = [KEY_B]
    token = OAuthToken.objects.get(account=account)
    assert crypto.key_id_of(token.access_token_enc) == "b"
    assert crypto.decrypt(token.refresh_token_enc, f"oauth:{account.pk}:refresh") == "ref"

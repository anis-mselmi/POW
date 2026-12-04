"""AES-256-GCM encryption for secrets at rest (OAuth tokens). Keys are versioned so they can be rotated.

TOKEN_ENCRYPTION_KEYS is a list of `key_id:base64(32 bytes)`; the first key encrypts, every listed key decrypts.
Ciphertext format: `key_id.base64url(nonce).base64url(ciphertext+tag)`. The purpose string is bound as associated data.
"""

import base64
import binascii
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings

KEY_BYTES = 32
NONCE_BYTES = 12


class CryptoError(Exception):
    """A secret could not be encrypted or decrypted (missing, unknown or wrong key, or tampered data)."""


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64url(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def parse_keys(entries: list[str]) -> dict[str, bytes]:
    """Ordered key_id -> key; raises CryptoError on a malformed entry."""
    keys: dict[str, bytes] = {}
    for entry in entries:
        kid, sep, encoded = entry.strip().partition(":")
        if not sep or not kid or "." in kid:
            raise CryptoError("each key must be `key_id:base64key` and the id must not contain '.'")
        try:
            key = base64.b64decode(encoded, validate=True)
        except binascii.Error as exc:
            raise CryptoError(f"key {kid} is not valid base64") from exc
        if len(key) != KEY_BYTES:
            raise CryptoError(f"key {kid} must decode to {KEY_BYTES} bytes")
        keys[kid] = key
    return keys


def _keys() -> dict[str, bytes]:
    return parse_keys(list(settings.TOKEN_ENCRYPTION_KEYS))


def is_configured() -> bool:
    try:
        return bool(_keys())
    except CryptoError:
        return False


def current_key_id() -> str:
    keys = _keys()
    if not keys:
        raise CryptoError("TOKEN_ENCRYPTION_KEYS is not set")
    return next(iter(keys))


def encrypt(plain: str, purpose: str) -> str:
    keys = _keys()
    if not keys:
        raise CryptoError("TOKEN_ENCRYPTION_KEYS is not set")
    kid, key = next(iter(keys.items()))
    nonce = os.urandom(NONCE_BYTES)
    sealed = AESGCM(key).encrypt(nonce, plain.encode(), purpose.encode())
    return f"{kid}.{_b64url(nonce)}.{_b64url(sealed)}"


def decrypt(payload: str, purpose: str) -> str:
    try:
        kid, nonce, sealed = payload.split(".")
    except ValueError as exc:
        raise CryptoError("malformed ciphertext") from exc
    key = _keys().get(kid)
    if key is None:
        raise CryptoError(f"unknown key id {kid}")
    try:
        return AESGCM(key).decrypt(_unb64url(nonce), _unb64url(sealed), purpose.encode()).decode()
    except (InvalidTag, ValueError, binascii.Error) as exc:
        raise CryptoError("ciphertext failed authentication") from exc


def key_id_of(payload: str) -> str:
    return payload.split(".", 1)[0]

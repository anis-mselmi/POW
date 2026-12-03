import hashlib
import re
from collections.abc import Mapping
from typing import Any

SECRET_KEY_PATTERN = re.compile(r"token|secret|password|code_verifier|authorization|cookie", re.IGNORECASE)
REDACTED = "[redacted]"

MIME_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"%PDF-", "application/pdf"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
)


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sniff_mime(data: bytes) -> str | None:
    for signature, mime in MIME_SIGNATURES:
        if data.startswith(signature):
            return mime
    return None


def safe_file_name(name: str) -> str:
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = re.sub(r"[^\w .()-]", "_", base).strip()
    return (cleaned or "document")[:200]


def scrub(value: Any) -> Any:
    if isinstance(value, Mapping):
        return {k: (REDACTED if SECRET_KEY_PATTERN.search(str(k)) else scrub(v)) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [scrub(v) for v in value]
    return value

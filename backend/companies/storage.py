from django.conf import settings
from django.core import signing
from django.core.files.storage import FileSystemStorage

from core.errors import forbidden

DOWNLOAD_SALT = "companies.evidence-download"


def private_storage() -> FileSystemStorage:
    return FileSystemStorage(location=str(settings.PRIVATE_MEDIA_ROOT))


def make_download_token(evidence_id: int, user_id: int) -> str:
    return signing.dumps({"evidence": evidence_id, "user": user_id}, salt=DOWNLOAD_SALT)


def read_download_token(token: str) -> tuple[int, int]:
    try:
        payload = signing.loads(token, salt=DOWNLOAD_SALT, max_age=settings.SIGNED_URL_TTL_SECONDS)
    except signing.BadSignature as exc:
        raise forbidden("This download link is invalid or has expired", "invalid_link") from exc
    return int(payload["evidence"]), int(payload["user"])

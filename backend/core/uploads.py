"""Request and upload size limits enforced before Django buffers or spools a body."""

from collections.abc import Callable
from typing import Any

from django.conf import settings
from django.core.files.uploadhandler import FileUploadHandler
from django.http import HttpRequest, HttpResponse, JsonResponse

from core.errors import ApiError


def max_upload_bytes() -> int:
    return int(settings.MAX_UPLOAD_MB) * 1024 * 1024


def max_request_bytes() -> int:
    """One upload plus room for the multipart envelope and form fields."""
    return max_upload_bytes() + 1024 * 1024


def too_large_message() -> str:
    return f"Upload exceeds {settings.MAX_UPLOAD_MB} MB"


class RequestSizeMiddleware:
    """Rejects a declared Content-Length above the limit with 413, without reading the body."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        try:
            length = int(request.META.get("CONTENT_LENGTH") or 0)
        except ValueError:
            return JsonResponse({"error": "bad_request", "message": "Invalid Content-Length"}, status=400)
        if length > max_request_bytes():
            return JsonResponse({"error": "too_large", "message": too_large_message()}, status=413)
        return self.get_response(request)


class SizeLimitedUploadHandler(FileUploadHandler):
    """Stops a multipart upload once its streamed bytes pass the limit (covers chunked bodies)."""

    def __init__(self, request: HttpRequest | None = None) -> None:
        super().__init__(request)
        self.received = 0

    def receive_data_chunk(self, raw_data: bytes, start: int) -> bytes:
        self.received += len(raw_data)
        if self.received > max_upload_bytes():
            raise ApiError(413, "too_large", too_large_message())
        return raw_data

    def file_complete(self, file_size: int) -> Any:
        return None

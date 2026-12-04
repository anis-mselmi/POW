from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, RequestFactory
from pytest_django.fixtures import Settings as SettingsWrapper

from accounts.roles import Role, grant
from companies.models import Company, VerificationEvidence
from core.errors import ApiError
from core.uploads import SizeLimitedUploadHandler, max_request_bytes
from tests.factories import CompanyFactory, UserFactory

pytestmark = pytest.mark.django_db

PNG = b"\x89PNG\r\n\x1a\n"


@pytest.fixture
def owner_client(settings: SettingsWrapper) -> Client:
    settings.MAX_UPLOAD_MB = 1
    user = UserFactory()
    grant(user, Role.COMPANY)
    CompanyFactory(owner=user, status=Company.Status.UNVERIFIED)
    client = Client()
    client.force_login(user)
    return client


def test_declared_body_over_the_limit_is_refused_before_reading(owner_client: Client) -> None:
    response = owner_client.post(
        "/api/company/evidence",
        data=b"x",
        content_type="multipart/form-data; boundary=b",
        CONTENT_LENGTH=str(max_request_bytes() + 1),
    )
    assert response.status_code == 413
    assert response.json()["error"] == "too_large"
    assert VerificationEvidence.objects.count() == 0


def test_streamed_file_over_the_limit_stops_with_413(owner_client: Client) -> None:
    big = SimpleUploadedFile("big.png", PNG + b"0" * (1024 * 1024 + 10), content_type="image/png")
    response = owner_client.post("/api/company/evidence", data={"kind": "business-registration", "file": big})
    assert response.status_code == 413
    assert VerificationEvidence.objects.count() == 0


def test_file_under_the_limit_is_accepted(owner_client: Client) -> None:
    small = SimpleUploadedFile("ok.png", PNG + b"0" * 1000, content_type="image/png")
    response = owner_client.post("/api/company/evidence", data={"kind": "business-registration", "file": small})
    assert response.status_code == 200
    assert VerificationEvidence.objects.count() == 1


def test_more_than_one_file_per_request_is_refused(owner_client: Client) -> None:
    files = [SimpleUploadedFile(f"{i}.png", PNG, content_type="image/png") for i in range(2)]
    response = owner_client.post(
        "/api/company/evidence", data={"kind": "business-registration", "file": files[0], "extra": files[1]}
    )
    assert response.status_code == 400
    assert VerificationEvidence.objects.count() == 0


def test_invalid_content_length_is_a_bad_request(client: Client) -> None:
    response = client.post("/api/auth/login", data=b"{}", content_type="application/json", CONTENT_LENGTH="abc")
    assert response.status_code == 400


def test_handler_counts_chunks_without_a_content_length(settings: SettingsWrapper) -> None:
    settings.MAX_UPLOAD_MB = 1
    handler = SizeLimitedUploadHandler(RequestFactory().post("/"))
    chunk = BytesIO(b"0" * (512 * 1024)).read()
    handler.receive_data_chunk(chunk, 0)
    handler.receive_data_chunk(chunk, len(chunk))
    with pytest.raises(ApiError) as caught:
        handler.receive_data_chunk(b"0", 2 * len(chunk))
    assert caught.value.status == 413

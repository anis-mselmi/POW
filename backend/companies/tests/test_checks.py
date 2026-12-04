import dns.exception
import pytest

from companies.checks import (
    CompanyFacts,
    DuplicateCandidate,
    duplicate_checks,
    impersonation_check,
    levenshtein,
    name_similarity,
    normalize_name,
    registrable_domain,
    run_company_checks,
    website_domain,
)


def facts(**overrides: object) -> CompanyFacts:
    base: dict[str, object] = {
        "id": 1,
        "legal_name": "Orbitly SARL",
        "normalized_name": "orbitly",
        "country": "TN",
        "registration_number": "",
        "website": "https://orbitly.io",
        "website_domain": "orbitly.io",
        "email_domain": "orbitly.io",
    }
    base.update(overrides)
    return CompanyFacts(**base)  # type: ignore[arg-type]


def candidate(**overrides: object) -> DuplicateCandidate:
    base: dict[str, object] = {
        "legal_name": "Other Co",
        "normalized_name": "other",
        "website_domain": "other.com",
        "registration_number": "",
        "country": "FR",
        "id": 99,
    }
    base.update(overrides)
    return DuplicateCandidate(**base)  # type: ignore[arg-type]


def dns_ok(hostname: str, record: str) -> int:
    return 1


def dns_missing_mx(hostname: str, record: str) -> int:
    return 0 if record == "MX" else 1


def dns_failing(hostname: str, record: str) -> int:
    raise dns.exception.Timeout()


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Orbitly SARL", "orbitly"),
        ("  Société Générale SA ", "societe generale"),
        ("Acme, Inc.", "acme"),
    ],
)
def test_normalize_name_strips_legal_suffixes_and_accents(raw: str, expected: str) -> None:
    assert normalize_name(raw) == expected


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://www.orbitly.io/careers", "orbitly.io"),
        ("https://jobs.example.co.uk", "example.co.uk"),
        ("ftp://orbitly.io", None),
        ("https://127.0.0.1", None),
        ("https://localhost", None),
        ("not a url", None),
    ],
)
def test_website_domain_accepts_only_public_http_domains(url: str, expected: str | None) -> None:
    assert website_domain(url) == expected


def test_registrable_domain_rejects_ip_and_empty_hosts() -> None:
    assert registrable_domain("10.0.0.1") is None
    assert registrable_domain("") is None


def test_levenshtein_and_similarity() -> None:
    assert levenshtein("kitten", "sitting") == 3
    assert name_similarity("", "") == 0.0
    assert name_similarity("orbitly", "orbitly") == 1.0
    assert round(name_similarity("orbitly", "orbitli"), 2) == 0.86


def test_clean_company_passes_automated_checks_except_manual_registry() -> None:
    checks = run_company_checks(
        facts(), "nadia@orbitly.io", 2, other_companies=[], verified_companies=[], dns_lookup=dns_ok
    )
    by_key = {c.key: c for c in checks}
    assert by_key["website_format"].status == "pass"
    assert by_key["domain_consistency"].status == "pass"
    assert by_key["representative_email"].status == "pass"
    assert by_key["email_reputation"].status == "pass"
    assert by_key["email_mx"].status == "pass"
    assert by_key["website_dns"].status == "pass"
    assert by_key["duplicates"].status == "pass"
    assert by_key["impersonation"].status == "pass"
    assert by_key["documents"].status == "pass"
    assert by_key["business_registry"].status == "not-performed"


def test_domain_mismatch_and_disposable_email_fail() -> None:
    mismatch = run_company_checks(
        facts(email_domain="gmail.com"),
        "nadia@gmail.com",
        1,
        other_companies=[],
        verified_companies=[],
        dns_lookup=dns_ok,
    )
    by_key = {c.key: c for c in mismatch}
    assert by_key["domain_consistency"].status == "fail"
    assert by_key["email_reputation"].status == "fail"
    assert "Free webmail" in by_key["email_reputation"].detail

    disposable = run_company_checks(
        facts(email_domain="mailinator.com", website="https://mailinator.com"),
        "x@mailinator.com",
        1,
        other_companies=[],
        verified_companies=[],
        dns_lookup=dns_ok,
    )
    assert {c.key: c for c in disposable}["email_reputation"].detail == "Disposable / temporary email domain"


def test_missing_mx_and_dns_errors_fail_without_raising() -> None:
    no_mx = {
        c.key: c
        for c in run_company_checks(
            facts(), "n@orbitly.io", 1, other_companies=[], verified_companies=[], dns_lookup=dns_missing_mx
        )
    }
    assert no_mx["email_mx"].status == "fail"
    assert no_mx["email_mx"].detail == "No MX records"

    errored = {
        c.key: c
        for c in run_company_checks(
            facts(), "n@orbitly.io", 1, other_companies=[], verified_companies=[], dns_lookup=dns_failing
        )
    }
    assert errored["email_mx"].status == "fail"
    assert errored["email_mx"].detail == "DNS lookup failed (Timeout)"
    assert errored["website_dns"].status == "fail"


def test_zero_documents_fails_documents_check() -> None:
    by_key = {
        c.key: c
        for c in run_company_checks(
            facts(), "n@orbitly.io", 0, other_companies=[], verified_companies=[], dns_lookup=dns_ok
        )
    }
    assert by_key["documents"].status == "fail"


def test_duplicate_reason_priority_matches_legacy_order() -> None:
    same_reg = candidate(registration_number="TN-123", country="TN", website_domain="x.com", normalized_name="x")
    checks = duplicate_checks(facts(registration_number="tn-123"), [same_reg])
    assert checks.status == "fail"
    assert "same registration number" in checks.detail

    same_domain = candidate(website_domain="orbitly.io", country="FR")
    assert "same website domain" in duplicate_checks(facts(), [same_domain]).detail

    same_name = candidate(normalized_name="orbitly", country="TN", website_domain="other.tn")
    assert "same name and country" in duplicate_checks(facts(), [same_name]).detail


def test_same_name_different_country_is_not_a_duplicate() -> None:
    other = candidate(normalized_name="orbitly", country="FR", website_domain="orbitly.fr")
    assert duplicate_checks(facts(), [other]).status == "pass"


def test_impersonation_flags_lookalike_with_different_domain_only() -> None:
    lookalike = candidate(legal_name="Orbitly", normalized_name="orbitli", website_domain="orbitli.com")
    flagged = impersonation_check(facts(), [lookalike])
    assert flagged.status == "fail"
    assert "Orbitly" in flagged.detail

    same_domain = candidate(normalized_name="orbitli", website_domain="orbitly.io")
    assert impersonation_check(facts(), [same_domain]).status == "pass"

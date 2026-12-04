import ipaddress
import re
import unicodedata
from collections.abc import Callable
from dataclasses import asdict, dataclass
from typing import Literal
from urllib.parse import urlparse

import dns.exception
import dns.resolver
import publicsuffix2

from .domains import DISPOSABLE_DOMAINS, FREE_MAIL_DOMAINS

CheckStatus = Literal["pass", "warn", "fail", "not-performed"]
DnsLookup = Callable[[str, str], int]

LEGAL_SUFFIX = re.compile(r"\b(sarl|sa|suarl|sas|sasu|gmbh|ltd|llc|inc|corp|plc|bv|srl|co)\b\.?")
LOOKALIKE_THRESHOLD = 0.85
DNS_TIMEOUT_SECONDS = 4.0


@dataclass(frozen=True)
class Check:
    key: str
    label: str
    status: CheckStatus
    detail: str

    def as_dict(self) -> dict[str, str]:
        return asdict(self)


def normalize_name(name: str) -> str:
    folded = unicodedata.normalize("NFKD", name.lower())
    stripped = "".join(ch for ch in folded if not unicodedata.combining(ch))
    without_suffix = LEGAL_SUFFIX.sub("", stripped)
    return re.sub(r"[^a-z0-9]+", " ", without_suffix).strip()


def registrable_domain(hostname: str) -> str | None:
    host = hostname.strip().lower().rstrip(".")
    if not host:
        return None
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        return None
    sld: str | None = publicsuffix2.get_sld(host, strict=True)
    return sld


def website_domain(website: str) -> str | None:
    parsed = urlparse(website)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return None
    return registrable_domain(parsed.hostname)


def levenshtein(a: str, b: str) -> int:
    previous = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        current = [i]
        for j, cb in enumerate(b, start=1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (ca != cb)))
        previous = current
    return previous[-1]


def name_similarity(a: str, b: str) -> float:
    longest = max(len(a), len(b))
    if longest == 0:
        return 0.0
    return 1 - levenshtein(a, b) / longest


def resolver_lookup(hostname: str, record: str) -> int:
    resolver = dns.resolver.Resolver()
    resolver.lifetime = DNS_TIMEOUT_SECONDS
    answer = resolver.resolve(hostname, record)
    return len(answer)


@dataclass(frozen=True)
class CompanyFacts:
    id: int
    legal_name: str
    normalized_name: str
    country: str
    registration_number: str
    website: str
    website_domain: str
    email_domain: str


@dataclass(frozen=True)
class DuplicateCandidate:
    legal_name: str
    normalized_name: str
    website_domain: str
    registration_number: str
    country: str
    id: int


def _duplicate_reason(company: CompanyFacts, other: DuplicateCandidate) -> str | None:
    if (
        company.registration_number
        and other.registration_number.lower() == company.registration_number.lower()
        and other.country == company.country
    ):
        return "same registration number"
    if other.website_domain == company.website_domain:
        return "same website domain"
    if other.normalized_name == company.normalized_name and other.country == company.country:
        return "same name and country"
    return None


def duplicate_checks(company: CompanyFacts, others: list[DuplicateCandidate]) -> Check:
    matches = [(o, reason) for o in others if (reason := _duplicate_reason(company, o))]
    if matches:
        detail = "; ".join(f"{o.legal_name} ({reason})" for o, reason in matches)
        return Check("duplicates", "Duplicate registrations", "fail", detail)
    return Check(
        "duplicates",
        "Duplicate registrations",
        "pass",
        "No other company with the same name, registration number or domain",
    )


def impersonation_check(company: CompanyFacts, verified: list[DuplicateCandidate]) -> Check:
    for other in verified:
        if (
            other.website_domain != company.website_domain
            and name_similarity(other.normalized_name, company.normalized_name) >= LOOKALIKE_THRESHOLD
        ):
            return Check(
                "impersonation",
                "Impersonation indicators",
                "fail",
                f"Name closely resembles verified company “{other.legal_name}” with a different domain",
            )
    return Check("impersonation", "Impersonation indicators", "pass", "No look-alike of a verified company found")


def run_company_checks(
    company: CompanyFacts,
    owner_email: str,
    evidence_count: int,
    *,
    other_companies: list[DuplicateCandidate],
    verified_companies: list[DuplicateCandidate],
    dns_lookup: DnsLookup = resolver_lookup,
) -> list[Check]:
    checks: list[Check] = []
    site = website_domain(company.website)
    website_ok = site is not None
    if website_ok and company.website.startswith("https://"):
        checks.append(Check("website_format", "Official website", "pass", f"Registrable domain {site}"))
    elif website_ok:
        checks.append(Check("website_format", "Official website", "warn", "Website does not use HTTPS"))
    else:
        checks.append(Check("website_format", "Official website", "fail", "Website is not a valid public domain"))

    email_domain = company.email_domain.lower()
    email_registrable = registrable_domain(email_domain) or email_domain
    domain_match = website_ok and email_registrable == site
    checks.append(
        Check(
            "domain_consistency",
            "Website ↔ email domain",
            "pass" if domain_match else "fail",
            f"Company email domain matches {site}"
            if domain_match
            else f"Email domain {email_domain} does not match website domain {site or '(invalid)'}",
        )
    )

    account_domain = owner_email.rsplit("@", maxsplit=1)[-1].lower() if "@" in owner_email else ""
    account_registrable = registrable_domain(account_domain) or account_domain
    checks.append(
        Check(
            "representative_email",
            "Representative uses company email",
            "pass" if account_registrable == email_registrable else "warn",
            f"Account email domain is {account_domain}",
        )
    )

    if email_registrable in DISPOSABLE_DOMAINS or account_domain in DISPOSABLE_DOMAINS:
        checks.append(
            Check("email_reputation", "Email domain reputation", "fail", "Disposable / temporary email domain")
        )
    elif email_registrable in FREE_MAIL_DOMAINS:
        checks.append(
            Check(
                "email_reputation",
                "Email domain reputation",
                "fail",
                "Free webmail provider declared as company domain",
            )
        )
    else:
        checks.append(
            Check("email_reputation", "Email domain reputation", "pass", "Not a known disposable or free-mail domain")
        )

    checks.append(_mx_check(email_domain, dns_lookup))
    if website_ok:
        checks.append(_website_dns_check(urlparse(company.website).hostname or "", dns_lookup))

    checks.append(duplicate_checks(company, other_companies))
    checks.append(impersonation_check(company, verified_companies))
    checks.append(
        Check(
            "documents",
            "Supporting documents",
            "pass" if evidence_count > 0 else "fail",
            f"{evidence_count} document(s) uploaded",
        )
    )
    checks.append(
        Check(
            "business_registry",
            "Official business registry",
            "not-performed",
            f"No authoritative registry API adapter is configured for {company.country}. "
            "The registration number must be checked manually by an administrator.",
        )
    )
    return checks


def _mx_check(email_domain: str, dns_lookup: DnsLookup) -> Check:
    try:
        count = dns_lookup(email_domain, "MX")
    except dns.exception.DNSException as exc:
        return Check("email_mx", "Email domain accepts mail (MX)", "fail", f"DNS lookup failed ({type(exc).__name__})")
    if count:
        return Check("email_mx", "Email domain accepts mail (MX)", "pass", f"{count} MX record(s)")
    return Check("email_mx", "Email domain accepts mail (MX)", "fail", "No MX records")


def _website_dns_check(hostname: str, dns_lookup: DnsLookup) -> Check:
    try:
        count = dns_lookup(hostname, "A")
    except dns.exception.DNSException:
        return Check("website_dns", "Website resolves in DNS", "fail", "Website hostname does not resolve")
    if count:
        return Check("website_dns", "Website resolves in DNS", "pass", f"{count} A record(s)")
    return Check("website_dns", "Website resolves in DNS", "fail", "No A records")


def failed(checks: list[Check]) -> list[Check]:
    return [c for c in checks if c.status == "fail"]

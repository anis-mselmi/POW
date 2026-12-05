from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent.parent
REPO_DIR = BASE_DIR.parent

env = environ.Env(
    DEBUG=(bool, False),
    SECRET_KEY=(str, "dev-insecure-change-me"),
    ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    DATABASE_URL=(str, "postgres://pow:pow@localhost:5432/pow"),
    REDIS_URL=(str, "redis://localhost:6379/0"),
    CSRF_TRUSTED_ORIGINS=(list, ["http://localhost:5173"]),
    AI_BACKEND=(str, "rules"),
    AI_ALLOW_SYNTHETIC_MODELS=(bool, False),
    MODEL_REVISIONS=(dict, {"embed": None, "skill": None, "rank": None, "score": None}),
    AI_SHADOW=(bool, False),
    AI_MODEL_TRAFFIC_PERCENT=(int, 100),
    MODEL_CACHE_DIR=(str, str(BASE_DIR / ".model-cache")),
    ADMIN_EMAILS=(list, []),
    SESSION_COOKIE_SECURE=(bool, False),
    RATE_LIMIT_ENABLED=(bool, True),
    TRUSTED_PROXY_COUNT=(int, 0),
    TOKEN_ENCRYPTION_KEYS=(list, []),
    APP_ORIGIN=(str, "http://localhost:5173"),
    EMAIL_BACKEND=(str, "django.core.mail.backends.console.EmailBackend"),
    DEFAULT_FROM_EMAIL=(str, "POW <no-reply@localhost>"),
    CACHE_BACKEND=(str, "locmem"),
    CELERY_TASK_ALWAYS_EAGER=(bool, False),
    DEMO_LOGIN=(bool, False),
)
for env_file in (REPO_DIR / ".env", BASE_DIR / ".env"):
    if env_file.exists():
        environ.Env.read_env(env_file, overwrite=False)

SECRET_KEY = env("SECRET_KEY")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env("CSRF_TRUSTED_ORIGINS")
DEMO_LOGIN = env("DEMO_LOGIN")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "core",
    "accounts",
    "moderation",
    "companies",
    "challenges",
    "quizzes",
    "events",
    "submissions",
    "certificates",
    "notifications",
    "recruitment",
    "ai",
    "integrations",
    "synthetic",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "core.headers.SecurityHeadersMiddleware",
    "core.uploads.RequestSizeMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "pow.urls"
WSGI_APPLICATION = "pow.wsgi.application"
ASGI_APPLICATION = "pow.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DATABASES = {"default": env.db("DATABASE_URL")}
DATABASES["default"]["CONN_MAX_AGE"] = 60

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

LANGUAGE_CODE = "en"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = env("SESSION_COOKIE_SECURE")
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = SESSION_COOKIE_SECURE
SESSION_COOKIE_AGE = 60 * 60 * 72

AI_BACKEND = env("AI_BACKEND")
AI_ALLOW_SYNTHETIC_MODELS = env("AI_ALLOW_SYNTHETIC_MODELS")
MODEL_REVISIONS = env("MODEL_REVISIONS")
MODEL_CACHE_DIR = env("MODEL_CACHE_DIR")
AI_SHADOW = env("AI_SHADOW")
AI_MODEL_TRAFFIC_PERCENT = env("AI_MODEL_TRAFFIC_PERCENT")
ADMIN_EMAILS = [e.lower() for e in env("ADMIN_EMAILS")]

PRIVATE_MEDIA_ROOT = env.path("PRIVATE_MEDIA_ROOT", default=str(BASE_DIR / "private_media"))
MAX_UPLOAD_MB = env.int("MAX_UPLOAD_MB", default=10)
DATA_UPLOAD_MAX_MEMORY_SIZE = (MAX_UPLOAD_MB + 1) * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024
FILE_UPLOAD_HANDLERS = [
    "core.uploads.SizeLimitedUploadHandler",
    "django.core.files.uploadhandler.MemoryFileUploadHandler",
    "django.core.files.uploadhandler.TemporaryFileUploadHandler",
]
DATA_UPLOAD_MAX_NUMBER_FILES = 1
DATA_UPLOAD_MAX_NUMBER_FIELDS = 200
SIGNED_URL_TTL_SECONDS = 300
GITHUB_TOKEN = env("GITHUB_TOKEN", default="")
CERTIFICATE_SIGNING_KEY = env("CERTIFICATE_SIGNING_KEY", default=SECRET_KEY)

CACHES = {
    "default": (
        {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": env("REDIS_URL"), "KEY_PREFIX": "pow"}
        if env("CACHE_BACKEND") == "redis"
        else {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "pow-default"}
    )
}
RATE_LIMIT_ENABLED = env("RATE_LIMIT_ENABLED")
RATE_LIMIT_CACHE = "default"
TRUSTED_PROXY_COUNT = env("TRUSTED_PROXY_COUNT")
TOKEN_ENCRYPTION_KEYS = env("TOKEN_ENCRYPTION_KEYS")
APP_ORIGIN = env("APP_ORIGIN")
EMAIL_BACKEND = env("EMAIL_BACKEND")
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL")
SERVER_EMAIL = DEFAULT_FROM_EMAIL
EMAIL_HOST = env("EMAIL_HOST", default="")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
EMAIL_TIMEOUT = 10
PASSWORD_RESET_TIMEOUT = 60 * 60
GITHUB_CLIENT_ID = env("GITHUB_CLIENT_ID", default="")
GITHUB_CLIENT_SECRET = env("GITHUB_CLIENT_SECRET", default="")
GITHUB_OAUTH_SCOPES = env("GITHUB_OAUTH_SCOPES", default="read:user")
FIGMA_CLIENT_ID = env("FIGMA_CLIENT_ID", default="")
FIGMA_CLIENT_SECRET = env("FIGMA_CLIENT_SECRET", default="")
FIGMA_OAUTH_SCOPES = env("FIGMA_OAUTH_SCOPES", default="current_user:read file_metadata:read file_versions:read")
LINKEDIN_CLIENT_ID = env("LINKEDIN_CLIENT_ID", default="")
LINKEDIN_CLIENT_SECRET = env("LINKEDIN_CLIENT_SECRET", default="")
LINKEDIN_OAUTH_SCOPES = env("LINKEDIN_OAUTH_SCOPES", default="openid profile email")

CELERY_BROKER_URL = env("REDIS_URL")
CELERY_RESULT_BACKEND = env("REDIS_URL")
CELERY_TASK_ALWAYS_EAGER = env("CELERY_TASK_ALWAYS_EAGER")
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TASK_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]

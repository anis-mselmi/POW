"""Hosted single-container demo (private Hugging Face Space): demo login and synthetic demo models, never real users.

Not for production: `pow.settings.prod` keeps DEMO_LOGIN and AI_ALLOW_SYNTHETIC_MODELS off.
"""

from .base import *

DEBUG = False
DEMO_LOGIN = True
AI_ALLOW_SYNTHETIC_MODELS = env.bool("AI_ALLOW_SYNTHETIC_MODELS", default=True)
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_NAME = "__Host-pow_session"
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
CELERY_TASK_ALWAYS_EAGER = True

FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

RUN pip install --no-cache-dir uv==0.5.*

WORKDIR /app

COPY pyproject.toml ./
RUN uv sync --no-dev --no-install-project

COPY . .
RUN uv sync --no-dev

ENV PATH="/app/.venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=pow.settings.prod

RUN python manage.py collectstatic --noinput

RUN useradd --create-home --uid 10001 pow && chown -R pow /app
USER pow

EXPOSE 8000
CMD ["gunicorn", "pow.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3"]

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

RUN pip install --no-cache-dir uv==0.5.*

COPY --from=pow_ml . /pow-ml

WORKDIR /app/backend

COPY pyproject.toml uv.lock ./
RUN uv sync --no-dev --no-install-project

COPY . .
RUN uv sync --no-dev

ENV PATH="/app/backend/.venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=pow.settings.prod

RUN python manage.py collectstatic --noinput

RUN useradd --create-home --uid 10001 pow && chown -R pow /app
USER pow

EXPOSE 8000
CMD ["gunicorn", "pow.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3"]

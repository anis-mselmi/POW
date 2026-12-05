FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

COPY --from=ghcr.io/astral-sh/uv:0.13.12 /uv /uvx /bin/

COPY --from=pow_ml . /pow-ml

WORKDIR /app/backend

COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

ARG AI_DEMO=0
RUN if [ "$AI_DEMO" = "1" ]; then \
      apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/* && \
      uv pip install --python .venv/bin/python "torch>=2.3" --index-url https://download.pytorch.org/whl/cpu && \
      uv pip install --python .venv/bin/python "lightgbm>=4.7" "scikit-learn>=1.5" "sqlalchemy>=2.0" ; \
    fi

COPY . .
RUN uv sync --locked --no-dev --inexact

ENV PATH="/app/backend/.venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=pow.settings.prod

RUN SECRET_KEY=collectstatic-only python manage.py collectstatic --noinput

RUN useradd --create-home --uid 10001 pow && mkdir -p private_media && chown pow private_media
USER pow

EXPOSE 8000
CMD ["gunicorn", "pow.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3"]

# POW on Google Cloud Run: one container (nginx for the web build, gunicorn for the API), database on Supabase.
# Build from the repo root: docker build -f deploy/cloudrun/Dockerfile .  AI runs on the rules predictor (Gate B).

ARG POW_ML_REF=v0.9.0

FROM node:22-bookworm-slim AS web
WORKDIR /repo
COPY package.json package-lock.json ./
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY web web
RUN npm run build -w @pow/web

FROM alpine:3.20 AS pow_ml
ARG POW_ML_REF
ADD https://github.com/anis-mselmi/pow-ml/archive/refs/tags/${POW_ML_REF}.tar.gz /src.tgz
RUN mkdir /pow-ml && tar -xzf /src.tgz -C /pow-ml --strip-components=1

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.13.12 /uv /bin/
COPY --from=pow_ml /pow-ml /pow-ml

WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY backend/ ./
RUN uv sync --locked --no-dev
ENV PATH="/app/backend/.venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=pow.settings.prod
RUN SECRET_KEY=collectstatic-only python manage.py collectstatic --noinput

COPY --from=web /repo/web/dist /srv/web
COPY deploy/cloudrun/nginx.conf /etc/pow-nginx.conf
COPY deploy/cloudrun/start.sh /start.sh
RUN useradd --create-home --uid 10001 pow \
    && chmod +x /start.sh \
    && mkdir -p /app/backend/private_media && chown pow /app/backend/private_media

ENV AI_BACKEND=rules \
    CACHE_BACKEND=locmem \
    SINGLE_INSTANCE=true \
    CELERY_TASK_ALWAYS_EAGER=true \
    TRUSTED_PROXY_COUNT=2 \
    ALLOWED_HOSTS=.run.app,localhost,127.0.0.1

USER pow
EXPOSE 8080
CMD ["/start.sh"]

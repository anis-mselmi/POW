# POW private demo Space: one container with Postgres, Django (gunicorn), nginx and the web build.
# AI runs on pow-ml models trained on synthetic data at build time ("AI · demo"); data resets on restart.

ARG POW_REF=main
ARG POW_ML_REF=v0.9.0

FROM node:22-bookworm-slim AS web
ARG POW_REF
ADD https://github.com/anis-mselmi/POW/archive/${POW_REF}.tar.gz /src.tgz
RUN mkdir /pow && tar -xzf /src.tgz -C /pow --strip-components=1
WORKDIR /pow
RUN npm ci --no-audit --no-fund && npm run build -w @pow/web

FROM python:3.12-slim
ARG POW_REF
ARG POW_ML_REF
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql nginx libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.13.12 /uv /bin/

ADD https://github.com/anis-mselmi/POW/archive/${POW_REF}.tar.gz /tmp/pow.tgz
ADD https://github.com/anis-mselmi/pow-ml/archive/refs/tags/${POW_ML_REF}.tar.gz /tmp/pow-ml.tgz
RUN mkdir -p /app /pow-ml \
    && tar -xzf /tmp/pow.tgz -C /app --strip-components=1 \
    && tar -xzf /tmp/pow-ml.tgz -C /pow-ml --strip-components=1 \
    && rm /tmp/pow.tgz /tmp/pow-ml.tgz

WORKDIR /app/backend
RUN uv sync --locked --no-dev \
    && uv pip install --python .venv/bin/python "torch>=2.3" --index-url https://download.pytorch.org/whl/cpu \
    && uv pip install --python .venv/bin/python "lightgbm>=4.7" "scikit-learn>=1.5" "sqlalchemy>=2.0"
ENV PATH="/app/backend/.venv/bin:$PATH"

RUN cd /pow-ml && python scripts/build_demo_models.py --out /models

COPY --from=web /pow/web/dist /srv/web
COPY nginx.conf /etc/pow-nginx.conf
COPY start.sh /start.sh

RUN useradd --create-home --uid 1000 user \
    && chmod +x /start.sh \
    && mkdir -p /app/backend/private_media && chown user /app/backend/private_media

ENV DJANGO_SETTINGS_MODULE=pow.settings.demo \
    DATABASE_URL=postgres://pow@127.0.0.1:5432/pow \
    ALLOWED_HOSTS=anis-mselmi-pow-demo.hf.space,localhost,127.0.0.1 \
    CSRF_TRUSTED_ORIGINS=https://anis-mselmi-pow-demo.hf.space \
    APP_ORIGIN=https://anis-mselmi-pow-demo.hf.space \
    TRUSTED_PROXY_COUNT=2 \
    CACHE_BACKEND=locmem \
    AI_BACKEND=model \
    AI_ALLOW_SYNTHETIC_MODELS=true \
    AI_MODEL_TRAFFIC_PERCENT=100 \
    AI_SHADOW=false \
    MODEL_REVISIONS=skill=demo,rank=demo,score=demo \
    MODEL_CACHE_DIR=/models \
    ADMIN_EMAILS=""

USER user
EXPOSE 7860
CMD ["/start.sh"]

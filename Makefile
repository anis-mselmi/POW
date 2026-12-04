.PHONY: help install up down migrate seed test lint typecheck backend-test backend-lint backend-typecheck web-test web-lint web-typecheck web-build dev openapi

help:
	@echo "make install        install backend (uv) and web (npm) dependencies"
	@echo "make up / down      start / stop postgres, redis, backend, worker, beat"
	@echo "make migrate        apply Django migrations to the compose database"
	@echo "make dev            run the web app on :5173 (proxies /api to :8000)"
	@echo "make test           backend + web tests"
	@echo "make lint           backend ruff + web eslint"
	@echo "make typecheck      backend mypy + web tsc + legacy server tsc"
	@echo "make openapi        export web/openapi.json and regenerate web/src/api/schema.ts"

install:
	cd backend && uv sync
	npm ci

up:
	docker compose up -d --build

down:
	docker compose down

migrate:
	cd backend && uv run python manage.py migrate

dev:
	npm run dev

test: backend-test web-test

backend-test:
	cd backend && uv run pytest

web-test:
	npm run test -w @pow/web

lint: backend-lint web-lint

backend-lint:
	cd backend && uv run ruff check . && uv run ruff format --check .

web-lint:
	npm run lint -w @pow/web

typecheck: backend-typecheck web-typecheck

backend-typecheck:
	cd backend && uv run mypy pow core accounts companies moderation challenges quizzes events submissions certificates notifications recruitment ai integrations synthetic tests conftest.py

web-typecheck:
	npm run typecheck -w @pow/web

web-build:
	npm run build -w @pow/web

openapi:
	cd backend && uv run python manage.py export_openapi
	npm run gen:api --workspace web

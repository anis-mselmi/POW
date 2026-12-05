# POW

**Prove your skills. Solve real problems. Get hired.**

A skills-verified engineering recruitment platform. Engineers solve scoped challenges from companies, company engineers review the work, and accepted contributions earn certificates and feed a recruitment pipeline. AI suggests (matching, skill levels, reviewer draft scores); a human always decides, and every score is labelled **AI** or **Rules**.

## Stack

| Part | Where | What |
|---|---|---|
| API | `backend/` | Django 5 + django-ninja, PostgreSQL, Redis, Celery |
| Web | `web/` | React + Vite + TypeScript, TanStack Query, typed client generated from the API's OpenAPI |
| AI | [`pow-ml`](https://github.com/anis-mselmi/pow-ml) (pinned tag) | Rules predictor plus LightGBM / IRT models behind one `PredictorProtocol`; no external AI APIs |

## Run everything in Docker

```bash
# once: build the local demo models (synthetic data, never published)
cd ../pow-ml && uv run python scripts/build_demo_models.py --out demo-models && cd ../pow

docker compose up --build        # http://localhost:8080
```

This starts Postgres, Redis, the API (migrates and loads the demo data), a Celery worker and the web app behind nginx. Sign in with one of the quick demo accounts on the login page. The AI runs in **local demo mode**: pow-ml models trained on synthetic data, shown as "AI · demo". Production never serves them.

## Develop

```bash
docker compose up -d postgres redis

cd backend
uv sync
uv run python manage.py migrate
uv run python manage.py seed_demo          # demo accounts, companies and challenges
uv run python manage.py runserver          # http://127.0.0.1:8000/api/docs

cd .. && npm install && npm run dev        # http://localhost:5173 (proxies /api)
```

`backend/.env.example` lists every setting. The tests refuse to run against a hosted database.

## Checks

| Command | What |
|---|---|
| `cd backend && uv run pytest` | API tests (PostgreSQL) |
| `cd backend && uv run ruff check . && uv run mypy …` | lint and strict types (see `Makefile`) |
| `npm run lint && npm run typecheck && npm test` | web lint, types and unit tests |
| `npm run test:e2e` | Playwright against the real API (`seed_demo` database) |
| `make openapi` | regenerate `web/openapi.json` and the typed client after an API change |

CI runs all of them, checks the OpenAPI schema for drift, and fails on any reference to an external AI API.

## Documentation

- [`STATUS.md`](STATUS.md) — what is done, measured and open
- [`docs/V2_PLAN.md`](docs/V2_PLAN.md) — architecture and phases
- [`docs/SECURITY.md`](docs/SECURITY.md) — security controls
- [`docs/CONTRACT_REQUESTS.md`](docs/CONTRACT_REQUESTS.md) — requests to pow-ml
- [`docs/archive/v1/`](docs/archive/v1/) — the archived v1 (TypeScript API) documents

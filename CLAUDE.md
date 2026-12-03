# pow — Claude Code instructions
- Your repo (read + write): ~/code/pow on branch v2. Sibling ~/code/pow-ml is READ ONLY (another session works there).
- Coordinate only through: pow/STATUS.md, pow/docs/CONTRACT_REQUESTS.md, pow-ml/CHANGELOG.md, pow-ml/STATUS.md.
- Every phase: start by reading ../pow-ml/CHANGELOG.md, ../pow-ml/README.md, ../pow-ml/STATUS.md; end with backend + frontend tests, type checks, lint, update STATUS.md, commit, push to origin v2. Never push to main.
- AI only through pow_ml.interface.PredictorProtocol from backend/ai/services.py. Missing contract feature → docs/CONTRACT_REQUESTS.md, never a workaround.
- No external AI APIs. The AI suggests, a human decides.
- The full brief is in docs/V2_BRIEF.md.

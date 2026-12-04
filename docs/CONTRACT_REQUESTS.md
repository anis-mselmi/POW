# Contract requests (pow → pow-ml)

Template for each request:

## <short title>
- **Status:** open | accepted | done | rejected
- **What:** the field, event type or method that is missing
- **Why:** the product behaviour that needs it
- **Example payload:** (JSON)

Checked against pow-ml tag `v0.3.3` (the version CI pins). Contract files: `pow_ml/schemas.py`, `pow_ml/interface.py`, `pow_ml/events.py`.

---

## 1. Impressions need a feature snapshot the rules predictor does not return
- **Status:** done in pow-ml v0.5.0 (`MatchOut.features`). The app fills `match_impression.feature_snapshot` from it and skips items without features.
- **What:** `MatchOut` has no feature values, but `MatchImpressionPayload.feature_snapshot: dict[str, float]` is required. Expose the per-challenge feature vector the predictor used (e.g. on `MatchOut.features: dict[str, float] | None`), or the event schema should make `feature_snapshot` optional when the model does not produce one.
- **Why:** every `match_impression` is training data. Logging `{}` for each impression would silently weaken the training set, so the app will not fake it.
- **Example payload:**
  ```json
  {"id": "c1", "score": 0.82, "eligible": true, "reasons": ["..."], "missing_skills": ["Docker"],
   "features": {"skills": 0.7, "difficulty": 1.0, "interests": 1.0, "availability": 0.9}}
  ```

## 2. Rubric criteria and scale differ from the app's rubric (business rule)
- **Status:** done in pow-ml v0.5.0. Keys are `correctness, code_quality, problem_solving, testing, documentation, communication`, scored 0–100. The app sends `architecture` never. Owner decision: the criteria are the app's. **Scale note:** the app's reviewers pick 1–5 steps, sent as step × 20 (same overall percent). **Confirmed by the owner (2026-12-04):** reviewers pick 1–5 steps, sent as step × 20 (0–100).
- **Scale correction (found in Phase 4):** the earlier note said the app scores 0–100. The app's reviewer UI scores each criterion in whole steps from 1 to 5, and the overall percent is the mean divided by 5. The app stores that scale. The contract's 0–10 floats must change to match. **Confirmed by the owner: 1–5 steps, sent as step × 20.**
- **What:** the app's rubric (`src/types/index.ts`, `RubricKey`) is `correctness, codeQuality, problemSolving, testing, documentation, communication`, scored 0–100. `RubricScores` is `correctness, code_quality, testing, documentation, architecture, communication`, scored 0–10. The app has `problemSolving`; the contract has `architecture` and no `problem_solving`.
- **Why:** the rubric is a rule the product must keep (reviewer grading and certificate averages). `draft` and `final` in `evaluation_submitted` must use the same six criteria the reviewer sees. Either the contract adds `problem_solving` (and `architecture` becomes optional or is dropped), or the product changes its rubric. That is a product decision, so the app will not rename criteria on its own.
- **Interim behaviour:** the app stores its own rubric and only sends the criteria the contract shares. Draft scores are not shown until this is resolved.
- **Example payload:**
  ```json
  {"correctness": 8.0, "code_quality": 7.5, "problem_solving": 7.0, "testing": 6.0, "documentation": 7.0, "communication": 8.5}
  ```

## 3. Engineer availability is hours per week; the app stores a category
- **Status:** done. The contract keeps `availability_hours_per_week` as is. The app stores it on `EngineerProfile` (0–168, nullable) next to the category; `GET/PUT /api/engineer/profile`.
- **What:** `EngineerIn.availability_hours_per_week: int` (0–168). The app's `Availability` is `open-to-work | freelance | internship | not-available`, with no hours.
- **Why:** the app has no weekly-hours field. Inventing hours from the category would be a workaround that changes the match score.
- **Example payload:**
  ```json
  {"availability_hours_per_week": 40}
  ```
- **Options:** (a) the app adds `availability_hours` to profiles (preferred, and the user can enter it); or (b) the contract accepts an availability category. The app will ask the user before choosing.

## 4. Submission evidence fields are required but not always available
- **Status:** done in pow-ml v0.5.0. The GitHub-derived counts are optional. The app sends `null` for any unknown count, never `0`. `has_figma` is always sent.
- **What:** `SubmissionEvidence` requires `lines_added, lines_removed, files_changed, test_files_changed, commits, review_rounds, has_figma` as ints/bools. The app only has a PR or repository URL, a Figma URL, and text. Some fields come only from the GitHub API with the engineer's OAuth, and not for Figma-only or repo-only submissions.
- **Why:** `score` must run before a reviewer opens a submission, and it cannot run without these values. Zero-filling them would produce misleading drafts.
- **Example payload:**
  ```json
  {"evidence": {"lines_added": null, "lines_removed": null, "files_changed": null, "has_figma": true}}
  ```
- **Requested change:** make the GitHub-derived counts optional (`int | None`), like `tests_passed` already is.

## 5. The app needs a model loader for the model backend (Phase 6)
- **Status:** done in pow-ml v0.6.0. The app calls `pow_ml.serve.load_all(revisions, cache_dir=MODEL_CACHE_DIR)` at startup. A loader result with no enabled component is served as the rules fallback, and each disabled reason is logged.
- **What:** the brief's `AI_BACKEND=model` path needs `ModelPredictor` and `load_all(MODEL_REVISIONS)` (`{"embed","skill","rank","score"}`), plus a stable way to report failures. Neither exists in `pow_ml` (only `RulesPredictor`). The `serve` extra (torch, sentence-transformers, lightgbm) is also not installed in the app.
- **Why:** the app falls back to `RulesPredictor` when loading fails. Without a loader, the model path cannot be wired even though the rules path works.
- **Interim behaviour:** Phase 6 uses `RulesPredictor` only, with `AI_BACKEND=rules` as the default. `model` is refused with a clear startup error.
- **Example payload:**
  ```python
  predictor = load_all({"embed": "v0.4.0", "skill": "v0.3.0", "rank": None, "score": None})
  ```

## 6. Enum mappings the app will apply (no contract change requested)
- **Status:** informational
- `EvaluationSubmittedPayload.decision` (`accept | reject | needs_work`) ↔ app (`accepted | rejected | revision-requested`). The app maps them; the contract stays as it is.
- `SkillIn.level` (1–5) ↔ app proficiency (`beginner..expert` → 2..5), and `preferred_difficulty` (1–4). These are the mappings already documented in pow-ml `CHANGELOG.md` v0.1.0.
- `ChallengeIn.category` carries the engineering field, as documented in pow-ml `CHANGELOG.md` v0.1.0.

## Events blocked until v0.4.0
- `evaluation_submitted` and `draft_score_shown` carry a `RubricScores` payload. The contract's criteria and scale (0–10) do not match the app's, so these events are **not logged yet**. Logging them with zeros or converted values would corrupt the training data. Certificates (`certificate_issued`) and submissions (`submission_created`) are logged now because their payloads match.

## #7 — Extractor table names (from pow-dev setup)
- **Problem:** `pow_ml/data/extract.py` reads `events`, `engineers`, `challenges`, `submissions`, `quiz_answers`, `applications`. The POW schema uses Django table names: `events_event`, `accounts_engineerprofile`, `challenges_challenge`, `submissions_submission`, `quizzes_quizanswer`, `challenges_application`.
- **Impact:** the `pow_ml_reader` role is granted on the Django tables, so the extractor fails as written.
- **Requested:** pow-ml to take the table names from configuration, or to read the Django names. Until then the app side can add read-only views with the names pow-ml expects.
- **Status:** done in pow-ml v0.7.1. `SNAPSHOT_TABLES` defaults to the Django names above; `scripts/extract_snapshot.py --tables` overrides them. The app pins v0.7.1 (CI `ref` + `backend/uv.lock`).

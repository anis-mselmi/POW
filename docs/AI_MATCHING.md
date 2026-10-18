# AI matching

Server: `server/src/ai/` · Client: `src/services/matching.ts` · Fallback: `src/lib/matching.ts`

## Pipeline

1. **Validate & normalise** (`matching.ts`, zod). Requests are size-capped (30 skills, 60 challenges, 4 000-char descriptions).
2. **Build texts.**
   - Profile (embedded as `RETRIEVAL_QUERY`): specialization, headline, skills with levels, interests. **Name, location, university and biography are never sent**, to keep demographic proxies out of ranking.
   - Challenge (`RETRIEVAL_DOCUMENT`): title, summary, description, technologies, requirements.
   - Each skill as a query: `"An engineer with hands-on experience in <skill>."`
3. **Embed** with `gemini-embedding-001` at 768 dimensions (L2-normalised). Two caches: process memory, then the `ai_embeddings` table (`vector(768)`, pgvector). The key is `sha256(provider | model | dim | task | text)`, so editing a profile or challenge automatically produces new embeddings.
4. **Hard eligibility** (deterministic): unpublished or past-deadline challenges get `eligible: false` with reasons and are ranked last.
5. **Score** (weights sum to 1):

| Component | Weight | Source |
| --- | --- | --- |
| Semantic profile ↔ challenge similarity | 0.45 | cosine, rescaled from [0.50, 0.72] |
| Relevance of the 3 strongest skills | 0.25 | skill-query ↔ challenge cosine, rescaled [0.55, 0.70] × proficiency × evidence weight |
| Listed technologies already on the profile | 0.10 | exact match + explicit aliases (`PostgreSQL` covers `SQL`, `Docker` covers `Docker Compose`, …) |
| Difficulty fit | 0.10 | deterministic |
| Field / interest fit | 0.10 | deterministic |

6. **Explain.** A template explanation is built only from computed facts. On the challenge page an LLM (`gemini-3.5-flash-lite`) may rewrite it in two sentences. Its output is **validated**: it is rejected, and the template used instead, if it:
   - mentions any known technology that is not among the profile's skills or the challenge's technologies;
   - claims years of experience or certifications;
   - predicts hiring;
   - mentions personal characteristics or percentages.

7. **Results are cached** in `matching_results` (24 h, key includes the algorithm version and the day).

## Self-declared vs demonstrated skills

Each relevant skill carries an evidence label:

- `verified`: backed by server evidence (`engineer_skill_evidence`: languages of the engineer's own public GitHub repos, or the language of a merged PR opened by their OAuth-connected account). Weight 1.0.
- `demo-record`: technologies of accepted contributions in the demo dataset. Weight 0.95.
- `self-declared`: listed on the profile only. Weight 0.85.

Evidence never **adds** a skill to a profile; it only changes how much a skill the engineer already lists is trusted. The LLM is told which skills are self-declared and may not present them as proven.

## Calibration (2026-10-18, gemini-embedding-001, 768d)

Measured on the seed data before choosing thresholds:

| Pair | Cosine |
| --- | --- |
| Backend profile ↔ "Optimize a backend API experiencing slow database queries" | 0.677 |
| Backend profile ↔ Figma dashboard / ML inference / React auth | 0.511 / 0.542 / 0.554 |
| "experience in PostgreSQL" ↔ slow-queries challenge | 0.683 |
| "experience in PyTorch" ↔ ML inference challenge | 0.712 |
| "experience in Figma" ↔ backend challenge | 0.580 |
| Bare skill names, e.g. `Figma ~ Java` vs `Java ~ Spring Boot` | 0.823 vs 0.832 |

The last row is why bare skill-to-skill similarity is **not** used: it does not separate related from unrelated skills. The skill-relevance threshold is 0.635, with "strong" from 0.66. The highest noise observed on seed data was 0.638.

Example (live, seed engineer Lucas, Java/Spring/PostgreSQL/Redis): *Optimize a Spring Boot REST API* scores 89, *Redesign a Figma analytics dashboard* scores 25. *Improve a PostgreSQL reporting query* lists no missing skills, because PostgreSQL covers SQL.

## Fallback

If `GEMINI_API_KEY` is missing (`503 ai_unconfigured`) or the provider fails (`503 ai_provider_error`, after retries with backoff on 429/5xx), the client uses the deterministic algorithm and shows it as **`rules`**, with the reason, wherever a score appears. Demo mode always uses the rule-based algorithm.

## Rules we hold ourselves to

- A match score is relevance, **not** a probability of being hired. The UI says so next to the breakdown.
- No demographic data is used, and none is sent to the AI provider.
- The LLM never introduces qualifications; validated output only.
- Rate-limited: rank and candidates endpoints 30/min, explain 15/min per client.

## Swapping providers

Implement `EmbeddingProvider` / `TextProvider` (`server/src/ai/provider.ts`) and construct it in `server/src/index.ts`. The `ai_embeddings` column is `vector(768)`; for another dimension, add a migration.

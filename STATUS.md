# pow v2 — STATUS

- Current phase: Phase 0 done (audit & plan committed in `docs/V2_PLAN.md`). Phase 1 in progress.
- Branch: `v2` (pushed to origin)
- Released pow-ml version: unknown — `anis-mselmi/pow-ml` did not exist on GitHub at last check. Its CHANGELOG, README, STATUS and `pow_ml` contract could not be read, so the event mapping and AI endpoints in the plan are provisional.
- What works: workspace set up (CLAUDE.md, docs/V2_BRIEF.md, docs/CONTRACT_REQUESTS.md); audit and plan in docs/V2_PLAN.md.
- Blocked:
  - `gh` CLI not installed on this machine (`winget install --id GitHub.cli`, then `gh auth login`). The draft PR `v2 → main` is pending until this is fixed.
  - `anis-mselmi/pow-ml` repo not found on GitHub. Run the pow-ml session's Step 0 first. Phase 6 (AI) needs its contract; Phase 1's editable dependency needs the repo.
- Open decisions: see docs/V2_PLAN.md §9.
- Open contract requests: none yet (see docs/CONTRACT_REQUESTS.md).

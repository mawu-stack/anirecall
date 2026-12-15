# AniRecall Midterm vs. Current Main Comparison

- **Baseline:** `midterm-baseline` tag → commit `f9839ed` (`2026-11-19`)
- **Current:** `main` → commit `ed1c797` / `223b0ef` (`2026-12-15`)
- **Historical Note:** The multi-agent loop (`Interpreter -> Researcher -> Reviewer`) first appeared on **2026-12-07** in commit `18a78dd` (`feat(multi-agent): add Interpreter-Researcher-Reviewer loop, collaborationTrace, and AgentActivity UI`).

## Side-by-Side Comparison

| Metric | Midterm (`f9839ed`) | Now (`main`) | Ratio | How Measured |
| :--- | :--- | :--- | :--- | :--- |
| Distinct agent roles (Recall) | `1` (`runRecallAgent` linear pipeline in `lib/agent-core.js`) | `3` (`Interpreter`, `Searcher`, `Reviewer` in `lib/agent-core.js`) | `3.0x` | Code count |
| Max review / revision rounds | `0` (no review/revise loop) | `3` revision rounds (`AGENT_LIMITS.maxRounds: 4`) | `∞` (0 → 3) | Code count |
| Reviewer feedback & code overrides | `No` | `Yes` (`runReviewerAgent` + deterministic safeguards) | — | Code count |
| Max tool calls per search (`searchAnime` + `getAnimeDetails`) | `15` (`5` search + `10` details) | `40` (`16` search + `24` details) | `2.67x` | Code count |
| Fallback sources when AniList fails | `1` (`VERIFIED_ANIME_FIXTURES` only in `lib/anime-catalog.js`) | `2` (Jikan v4 API + `VERIFIED_ANIME_FIXTURES` in `lib/anime-catalog.js`) | `2.0x` | Code count |
| Input validation checks (`/api/agent/recall`) | `2` of `4` (`>2000` chars, wrong type; allows empty & whitespace) | `4` of `4` (empty, whitespace, `>2000` chars, wrong type) | `2.0x` | Code count + measured queries |
| Per-IP rate limiting (`/api/agent/recall`) | `0` (none) | `12` req/min/IP | `∞` (0 → 12) | Code count |
| LLM call cap (`MAX_LLM_CALLS`) | `0` (none in `lib/gemini-client.js`) | `10` default (`MAX_LLM_CALLS` in `lib/gemini-client.js`) | `∞` (0 → 10) | Code count |
| Overall request deadline | `None` (`3500ms` catalog search timeout only) | `20,000ms` (`20s` deadline + `8s` tool timeout w/ 1 retry) | — | Code count |
| Structured handoff trace returned to UI | `No` (`logs` debug array only) | `Yes` (`trace` array + `collaborationTrace.events`) | — | Code count |
| Automated unit test suites (`scripts/run-unit-tests.js`) | `22` suites | `54` suites | `2.45x` | Code count (`Test N` headers) |
| Automated unit test assertions (`scripts/run-unit-tests.js`) | `115` `assert(...)` lines | `255` executed assertions (`314` `assert(` lines) | `2.22x` (`2.73x` lines) | Measured (`npm run test:unit`) & code count |
| Positive query Top-3 hit rate (10 queries) | `10 / 10` (`100%`) | `10 / 10` (`100%`) | `1.0x` | Measured (15-query fake-fetch eval) |
| Invalid / failure cases rejected with `ok:false` / error (5 cases) | `2 / 5` (`fail-3000chars`, `fail-wrongtype`; empty/whitespace accepted HTTP 200; gibberish all-fail returned no error) | `5 / 5` (all 5 returned `ok:false` with message) | `2.5x` | Measured (15-query fake-fetch eval) |
| Agent revisions executed on ambiguous/harder queries | `0` across all 15 queries | `0.6` avg revisions (`9` total revisions across 15 queries) | `∞` (0 → 9) | Measured (15-query fake-fetch eval) |

## Ratios >= 5x (or Newly Introduced from 0)

- **Max review/revision rounds:** `0` → `3` (new capability; `∞` ratio)
- **Per-IP rate limiting:** `0` → `12` req/min/IP (new capability; `∞` ratio)
- **LLM call cap (`MAX_LLM_CALLS`):** `0` → `10` calls (new capability; `∞` ratio)
- **Executed revision cycles in 15-query evaluation:** `0` → `9` (`0.6` avg; `∞` ratio)

## Limitations

1. **Curated Fixture Overlap:** All 10 positive evaluation queries correspond to titles present in `VERIFIED_ANIME_FIXTURES`, which is why both `midterm-baseline` and `main` achieved `10 / 10` Top-3 hits even when AniList was simulated offline (`scene-3`).
2. **Mock LLM Only:** Evaluations ran with `LLM_PROVIDER=mock` and `GEMINI_API_KEY=""`; live Gemini structured clue extraction and semantic revision quality were not tested.
3. **Deterministic Fake `fetch`:** Catalog responses were served from a deterministic in-memory `FAKE_CATALOG` rather than live AniList/Jikan network endpoints, so real-world network latency and unindexed obscure titles are not reflected in hit rates.

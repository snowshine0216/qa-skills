# Stage 3 todo (see plan-stage-3.md)

- [x] 1 Mark escapes in settle (`settle/escapes.mjs`, `ai-missed` in `AI_LABELS`) — `fa66f38d0`
- [x] 2 Escape metrics; remove `defect.recall`; `BUILT_STAGE = 3` — `c408cd2f8`
- [x] 3 Queue cards: `escape-candidate`, `escape-reason` — `55ee89d64`
- [x] Checkpoint A (2026-11-17, scratch root, real collect, read-only):
  - 71 defects fetched; 24 on the 3 features qa-test-run tested (BCIN-9416, BCIN-10482, BCIN-1140).
  - `ai-found` 11; `candidate` 13 (11 on BCIN-9416, created 10-22 … 10-27; BCIN-10665, BCIN-10666
    on BCIN-10482); `confirmed` 0; no customer escapes.
  - `escape.recall` ok 7 / 7 settled, 17 pending (13 candidates + 4 AI defects not yet settled).
  - `escape.by-step` 0; `escape.by-code` unavailable `NO_CODEBOOK`. 13 escape cards in the queue.
- [x] 4 `jira-label.sh add-ai-missed <KEY>` (allowlist tests) — `f7b56887f`
- [x] 5 Answer handler: write label after save, log `jira-writes.jsonl`, retry, preview guard — `6a51b5c6b`
- [x] 6a Tab data: counts, weekly series, escape list — `c24feb1fc`
- [x] 6b Tab and queue rendering; desktop and mobile screenshots — `c24feb1fc`
- [x] Checkpoint B (scratch root, preview server :8137): answering BCFR-6572 "run" saved two
  corrections and logged `PREVIEW_ROOT` with no Jira call; Retry card, weekly bar, list and
  codebook line updated. 390 px: no sideways scroll; 0 console errors; light and dark checked.
  Evidence: `output/playwright/harness-scorecard/stage3-*.png` (this worktree).
- [x] 7 Codebook parser, `escape-code` cards, `escape.by-code`, `escape-codes` manifest command — `896c44e68`
- [x] 8 Docs: catalog, SPEC-by-function, SKILL.md, queue text, answer-key amendment (unsigned), HANDOFF
- [x] Checkpoint C (agent work): code review (4 required fixed: Retry without reason, escape state
  only on settle-marked rows, label conflicts under Data coverage, weekly by code) and security
  review (no Critical/High/Medium; manifest `<` escaped, 20 label writes per request). 2,173 tests
  green. Browser recheck with a temporary signed codebook (deleted, never committed).
- [x] Owner signed the answer-key amendment (2026-11-17); asked to ship and merge

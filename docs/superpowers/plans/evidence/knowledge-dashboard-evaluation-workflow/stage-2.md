# Stage 2 evidence — canonical sync runs and S1–S5 journey

Status: merged

## Rebase and branch provenance

- Branch: `codex/knowledge-dashboard-eval-s2`.
- Preserved the two untracked run-identity files with a named stash, fetched and pruned `origin`, rebased onto `origin/main`, then restored the files.
- Rebase result: the branch was already based on merged Stage 1 main commit `4e4b61da21007fb1f5a17582e91c0b6f1f70ce7c`; Stage 1 closeout commit `6ee2e753` remains the single pre-Stage-2 branch commit.

## Delivered behavior

- One shared run-ID contract produces `<source>-<release>-<UTC compact timestamp>-<8 hex>` identities for CLI and dashboard jobs. Resume and retry retain the logical run ID and append `-aNNN` attempts.
- Every production sync run, event, index, latest pointer, mirror, and staging path is derived from the dynamically resolved main worktree and stays under its `output/strategy-knowledge/confluence-sync` root.
- The configured release advances through exact S1–S5 phases, persists progress, enforces one global sync lock, uses observed worker maxima 4 pages / 2 attachments / 2 XMind conversions, and stops at `awaiting-review`.
- The active `26.08` pilot now contains eight XMind-backed feature candidates with 30 attachment roots and 4,097 terminal leaves, plus nine explicit `skipped:no-xmind-source` dispositions. The former active pilot is preserved through a digest-bearing migration record.
- `source-hierarchy.json` preserves ordered raw and glossary-expanded trees; `coverage-obligations.json` remains the deterministic terminal-leaf backtest projection.
- The initial versioned glossary expands DDA, DA, NDE, ICS, NA, and PS case-insensitively on exact tokens in one longest-first pass.
- Sync history, latest/no-op relationship, attempts, S1–S5, blockers, stop boundary, candidate/skip scope, and hierarchy/glossary previews are visible after reload.
- Artifact previews retain a 512 KiB display bound while approval digests stream over the complete file.

## TDD log

- Run identity RED: 2 failed / 6 passed; the former helper lowercased `T`/`Z`, ignored injected bytes, and did not validate the four-byte nonce. GREEN: 8 passed.
- S1–S5 reporting RED cases covered missing exact phases, old `complete` terminal wording, and independent CLI/dashboard locks. GREEN: canonical phase names, `awaiting-review`, and a shared lock pass.
- Registry RED cases covered non-durable history, duplicate logical runs on resume, and process-local locking. GREEN: five persistence/history/attempt/global-lock cases pass.
- Pilot RED cases rejected non-XMind eligibility, missing skip records, flattened hierarchy, and glossary token overlap. GREEN: XMind-only eligibility, 30 roots, stable leaves, and one-pass expansion pass.
- Preview-digest RED: bounded preview omitted a full-file digest. GREEN: visible bytes remain bounded while SHA-256 covers the complete artifact.
- One combined S1–S5 run initially failed because the recovery fixture expected the old terminal state `complete`; the fixture was updated to the planned `awaiting-review` contract and the full gate passed.

## Automated verification

| Gate | Result | Evidence |
|---|---|---|
| A1 run identity and persistence | PASS — 2 files, 10 tests | Unique, safe IDs and same-ID attempts |
| A2 S1–S5 and bounded parallelism | PASS — 13 files, 44 tests | Exact phases, partial/resume/retry, lock, 4/2/2 limits |
| A3 dashboard sync API/browser | PASS — API 2 files/12 tests; complete dashboard browser suite 15/15 | Reload, distinct history, no-op link, partial recovery |
| A4 configured release repeated twice | PASS | `configured-release-sync.json`; two IDs, same snapshot, second writes/downloads zero |
| A5 stop boundary | PASS | Both live runs ended `awaiting-review`; governed catalog and golden-manifest digests unchanged |
| A6 XMind-only pilot | PASS — 2 files/3 tests plus byte verification | 8 candidates, 30 roots, 4,097 leaves, 9 skips |
| A7 hierarchy/glossary | PASS — 5 files/19 tests including confinement/readers | Tree/order/leaf stability and six exact-token expansions |
| Inventory parity | PASS before merge | Authoritative main data has 132 indexed artifacts; merged-main rerun must show 188 including 56 candidate components |
| Functional size / whitespace | PASS — 8 changed core modules, zero violations; `git diff --check` clean | Focused size report and diff gate |
| Full repository | PASS | 1,489 Vitest files, 17,549 tests, 12 isolation suites, 138 Bats cases, 13 cleanup checks |

After merging the newer `origin/main` into the branch, the full gate was run again. Stage 2, isolation, all 151 Bats cases, and all 13 cleanup checks passed; the merged base itself introduced two unrelated failures in `executionContractShadow.test.mjs`. A focused run on clean, fast-forwarded `main` reproduced the identical 2 failed / 8 passed result (`captured_at` missing from a frozen BCIN-8337 fixture, followed by the fixture's undefined `routes`). Stage 2 does not change that execution-contract fixture or evaluator, so the failure is classified as pre-existing on merge commit `14a40052` and is recorded in the PR test notes rather than misattributed or silently omitted.

### Real configured-release identity

- Run 1: `cqt-feature-qa-26.08-20260804T061056164Z-db617981`.
- Run 2: `cqt-feature-qa-26.08-20260804T061141868Z-ebe52123`.
- Shared source snapshot: `sha256:a98daad74a6560b68c69871b3e77fd9f0e7606bf5d4b1b068dd3b61d20258649`.
- Each run discovered, accounted for, indexed, and dispositioned all 17 pages. The second recorded `unchanged=17`, `writes=0`, and `downloads=0`.
- Observed worker maxima were page 4, attachment 2, and XMind 2.
- A first verification pair detected an actual Confluence version change between runs and correctly refused to call it idempotent. That environmental event is retained in `transient-source-change.json`; the stable follow-up pair above passed.

## Eyeball evidence

All runtime evidence is under `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/`:

- `sync-s1-s5.png` — run ID, main output, exact phases, counts, and stop-at-review boundary.
- `repeated-sync-runs.png` — two unique histories, same snapshot/no-op relation, and latest marker.
- `xmind-partial-run.png` — unaffected S4/S5 completion plus XMind diagnosis/recovery guidance.
- `xmind-pilot-scope.png` — eight candidates and nine explicit skips.
- `hierarchy-glossary-preview.png` — ordered tree, raw/expanded toggle, and glossary provenance.
- `configured-release-sync.json` — live run identities, counters, phases, snapshot, worker maxima, and unchanged governed digests.
- `transient-source-change.json` — honest record of the rejected first pair caused by a live page update.
- `index-parity-premerge.json` — authoritative pre-merge inventory parity.

## Coverage map

| Milestone claim | Proof |
|---|---|
| Repeated syncs remain distinct and idempotent | A1, A4, repeated-run screenshot |
| One release processes many plans with bounded parallelism | A2, A4, S1–S5 screenshot |
| S1–S5 stop before publish/evaluation | A2, A5, unchanged governed digests |
| Resume/retry preserves logical history | A1, A2, partial-run screenshot |
| Every release page is accounted for | A4 and 17/17/17/17 counters |
| Only XMind-backed pages become golden candidates | A6 and pilot-scope screenshot |
| Hierarchy remains human-readable without losing leaf scoring | A7 and hierarchy screenshot |
| Glossary expansion is deterministic and provenance-bound | A7 and hierarchy/glossary screenshot |
| Large approval artifacts have trustworthy full-file digests | preview-digest regression and reader tests |

## Pull request and merge

- Pull request: [#629](https://github.com/xuyin_mstr/qa-skills/pull/629).
- Merge commit: `891126007d3df63d296657eee2c51c3f496c0425`.
- Merged-main inventory parity: PASS — 17 discovered/accounted/indexed pages and exactly 188 artifacts (132 release inventory artifacts plus 56 golden candidate components).
- The Stage 2 worktree was retained and switched to `codex/knowledge-dashboard-eval-s3` at the merged commit for the next milestone.

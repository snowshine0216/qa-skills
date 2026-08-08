# Handoff — Golden backtest correctness

## Goal

Prevent cross-feature Golden Plan contamination, make Golden source shape and evaluation state truthful, and provide a cutoff-aware four-case plan-quality backtest that compares generated plans with both human Golden plans and dedicated defect evidence. The governing plan is [Golden Backtest Correctness Implementation Plan](../superpowers/plans/2026-08-07-golden-backtest-correctness.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-07-golden-backtest-correctness.md`
- Closed together in PR #670:
  - **Stage 1 — Bind Golden sources to the page body**
  - **Stage 2 — Declare shape and evaluation truthfully**
  - **Stage 3 — Add cutoff-aware plan-quality backtest**
- Merge: `c2444cff276c0fa6c11a80c0eccee3eda34b4de8` into `main`
- Next workstream: execute the measured benchmark and resolve invalid cutoff inputs; this is follow-up work, not an unfinished implementation stage from PR #670.
- Integration branch: `main`

## Branch + PR

- Current handoff branch: `codex/golden-backtest-handoff`, based on `origin/main` at `489b24ce`
- Feature branch: `codex/golden-backtest-correctness` — historical; do not continue implementation on it because it is 38 commits behind current `main`.
- Feature PR: [#670](https://github.com/xuyin_mstr/qa-skills/pull/670) — merged on 2026-08-07 at 22:15:40Z
- Feature commits: `38225c30` (functional correction and benchmark), `7de14da9` (v0.16.40.0 release metadata)
- Handoff-only PR: none yet

## Environment & ports

- Repository root used for this work: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- Supported Node runtime follows the repository `.nvmrc`; use the repository runtime helper rather than installing Node with Homebrew.
- Start the knowledge dashboard with:

  ```bash
  bash skills/strategy-knowledge/scripts/run.sh dashboard
  ```

- Default dashboard: `http://127.0.0.1:4319/#/golden`
- No dashboard process was running on port 4320 when this handoff was captured.
- Local browser evidence exists under `output/playwright/`; `output/` is not tracked and will not survive worktree deletion unless copied deliberately.
- No credentials are needed for committed-fixture validation. Jira access is required to repair the three truncated cutoff trees, and normal QPO/defect-analysis credentials are required for new live runs.

## Done (with evidence)

- [x] Golden roots are admitted only from XMind links in the pinned page body; code, fenced code, comments, escaped links, images, raw HTML, and historical unlinked attachments are excluded — evidence: `pilotScope.test.mjs` plus merged commit `38225c30`.
- [x] BCDA-10101 is corrected to 1 XMind attachment / 176 terminal nodes, and BCED-5432 to 1 / 171 — evidence: corpus byte verification returned 8 candidates, 9 roots, 1,243 leaves, and 9 skips.
- [x] Candidate Goldens fail closed as `not_evaluated` and never report synthetic passes — evidence: merged knowledge-corpus suites and dashboard API tests.
- [x] The four-case benchmark contract is committed for BCVE-6124, BCFR-4963, BCVE-6862, and BCED-5432 — evidence: [benchmark README](../../skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md), `cases.json`, four dedicated defect reports, and four bounded analysis fixtures.
- [x] Snapshot rollback, Figma provenance, and defect-fixture identity are fail-closed — evidence: focused verification passed 18 tests across five files after the final review fixes.
- [x] Full repository verification passed after all functional and release changes — evidence: 1,590 Vitest files / 18,882 tests passed, 12-suite isolation gate passed, 153 Bats tests passed, and 13 cleanup checks passed.
- [x] Pre-push verification passed — evidence: 135 files / 2,478 tests passed before the feature branch push.
- [x] Desktop/mobile Golden UI verification completed with zero console errors or warnings — local evidence:
  - `output/playwright/golden-BCDA-10101-detail.png`, SHA-256 `eec5b9ede25fef2af210c44efb7bf20a469f5d9d94a16392a08e3f1cf90a3878`
  - `output/playwright/golden-source-shape-fixed.png`, SHA-256 `8e918c3d5cdb1034dd323e5a78a93809d1f02fd74398038671c6d273433da307`
- [x] Feature shipped — evidence: PR #670 state `MERGED`, merge commit `c2444cff276c0fa6c11a80c0eccee3eda34b4de8` is on `origin/main`.

## Remaining (ordered)

- [ ] Repair or fully paginate Jira comment retrieval, then rerun the pinned cutoff probes for BCVE-6124, BCFR-4963, and BCED-5432. Their current state is `invalid_cutoff_tree`; do not start generator trials for them while invalid.
- [ ] Run at least three cutoff-clean QPO generator trials per valid case with the exact `as_of` values in `cases.json`. BCVE-6862 is currently the only case whose cutoff probe is `ok`; all four primary lanes are still `not_run`.
- [ ] Select any manually captured Figma source run for the optional shadow lane, build its hash-bound provenance fixture, and run a separate `figma_shadow` trial. Never substitute the shadow result for the cutoff-clean primary result.
- [ ] Run exact checks before semantic judging. Then run and archive two independent plan-versus-Golden judgments and two independent plan-versus-defects judgments per valid generator trial.
- [ ] Reconcile exact and semantic results into `reports/preliminary.md`, keep disagreements outside the score denominator, and obtain human dispositions for every disagreement or invalid row.
- [ ] Implement the P2 follow-up in `TODOS.md`: make corpus regeneration transactional so interruption or concurrent builders cannot expose a mixed old/new corpus.
- [ ] Ship this handoff-only branch if the handoff should be retained on `main`; no PR exists for it yet.

## Deviations

- The approved plan described three stage branches, but the user asked to continue through the work and then ship, so all three stages landed together in PR #670.
- The initial preliminary report is intentionally unscored. No cutoff-clean generator trial or LLM judge archive was fabricated to make the benchmark appear complete.
- Three cutoff probes failed closed because Jira comment streams were truncated. Their dates were not guessed and generation was not started.
- Optional later-Figma evidence was not available for the four cases. The committed contract supports it, but no capture was backdated or borrowed from another feature.
- Adversarial review found non-transactional corpus publication as P2. It was recorded in `TODOS.md` instead of expanding PR #670 into a storage redesign.

## Awaiting human confirmation

- Confirm that “internal issue” means associated Jira issues of type Defect or Bug for all four feature scopes.
- Confirm that exactly one millisecond before the earliest internal issue creation time is the desired cutoff policy.
- Identify any manual Figma capture source run to use for each optional shadow lane.
- Choose whether Figma-shadow delta should be reported per scenario, per Golden obligation, or both.
- Approve the corrected page-linked attachment rule before any candidate Golden is promoted.

## Gotchas & landmines

- Candidate Goldens are not approved Goldens. `not_evaluated` and `passed: null` are deliberate; do not turn missing trials into zero scores or passes.
- The Golden “root” count means linked XMind attachments. The “terminal node” count means non-empty terminal XMindMark nodes, not scenario count.
- `--reuse-evidence-from` is forbidden for the Figma shadow lane because it also carries Jira and Confluence evidence. Use only the hash-bound `--figma-frames-dir` flow.
- `build-analysis-fixtures.mjs` reads dedicated live outputs under `output/defects-analysis/<KEY>/`; it rejects foreign/incomplete task or scope identities and report/defect-key mismatches. Do not replace those outputs with another feature’s run.
- The full Vitest suite has pre-existing load flakes. One dashboard replay Activity assertion failed once and passed 20/20 isolated; one QA-browser fixture `git add .` exceeded its 4-second timeout and passed 3/3 isolated. The final full `npm test` run was green.
- Exact checks must precede LLM checks. An identity, digest, cutoff, grammar, partition, contamination, or provenance failure makes the case invalid and unscored.
- The current handoff branch starts from current `main`; do not reset it to the historical feature branch.

## Next command to run

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test && node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCVE-6862 --as-of 2026-06-26T05:32:00.600Z
```

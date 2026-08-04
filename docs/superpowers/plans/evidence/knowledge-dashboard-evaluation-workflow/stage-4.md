# Stage 4 evidence — offline evaluation, historical import, hierarchy backtest, and operator guide

Status: merged and verified from main

## Branch provenance

- Branch: `codex/knowledge-dashboard-eval-s4`.
- Base: merged Stage 3 main commit `31404236510b482f814caa90d8c11f6c388494c0`.
- Stage 3 closure commit `9103ad74` records the preceding merge before Stage 4 implementation.

## Delivered behavior

- A verification-only importer consumed the preserved Stage 6 worktree corpus only after validating Stage 1's genuine `absent` proof. Five valid runs were copied to canonical main output with file digests, deterministic `legacy-v1-*` IDs, non-overwrite/idempotent behavior, symlink rejection, source-byte preservation, and the explicit `legacy-v1/non-xmind-policy` label.
- The dashboard launches allowlisted `phase0`, `phase45`, `golden`, and `all` evaluations with server-generated identities, forced offline execution, main-output confinement, bounded subprocess logs, durable queued/running/completed/failed state, progress, reload reconnection, output refresh, and a shared sync/evaluation mutation lock.
- The golden evaluator preserves complete ordered XMind hierarchies while keeping terminal-leaf coverage as the scoring denominator. It groups multiple obligation IDs into one scenario, excludes structural groups and empty placeholders from accidental scoring, and reports branch, sibling-order, section-placement, hierarchy-digest, and glossary compatibility.
- Golden case detail links directly to `source-hierarchy.json`, `coverage-obligations.json`, and `reference-plan.md`. Imported and new evaluation cases, reports, traces, and retrieval replay are drillable.
- Direct evaluation and dashboard output resolve from Git's main worktree, never the linked code checkout. Evaluation remains optional and an absent/empty root leaves all non-evaluation workspaces usable.
- The canonical README documents startup, configured roots, S1–S5 and 4/2/2 parallelism, repeated runs, XMind recovery, hierarchy/leaf/glossary behavior, governed reviews and journal, evaluation, output paths, verification, and troubleshooting. SKILL/help/docs are checked against it.

## TDD and review log

- Import RED covered the missing module, digest/schema validation, idempotency, occupied mismatch, and absent proof. A pre-landing adversarial review added a new RED where an identical symlink target was wrongly accepted; GREEN rejects the symlink before byte comparison.
- Evaluation RED covered missing adapter/registry/API/UI behavior. GREEN covers suite allowlisting, minimal offline environment, output confinement, bounded logs, durable progress/reload/failure, duplicate starts, and real shared-lock exclusion between sync and evaluation.
- Hierarchy RED covered missing v2 loading, dropped leaves, reorder detection, grouped obligations, structural groups, and glossary drift. GREEN preserves all eight active candidates with no compatibility failures.
- Browser RED exposed omitted hierarchy metrics/artifact links, ambiguous suite selectors, selection of a one-case fixture instead of the real run, and a main-root fixture regression. All were corrected before the complete browser run.
- The broad size command in the plan exposed eleven unrelated legacy violations. The Stage 4 ratchet was corrected to the eleven changed production/report modules; all pass, while the unrelated debt remains honestly visible rather than being attributed to this stage.

## Automated verification

| Gate | Result | Evidence |
|---|---|---|
| A1 historical import | PASS | Five valid runs; zero rejected; repeat reports `already-present`; source and destination file digests match; symlink and mismatch regressions pass |
| A2 imported compatibility | PASS | Imported metadata, 33-case legacy `all`, artifacts, cases, and digests are readable and drillable |
| A3 governed evaluation job | PASS | Adapter/registry/server tests cover allowlist, offline env, output boundary, logs, state, reconnect, failure, duplicate start, and sync/eval mutual exclusion |
| A4 real dashboard evaluation | PASS | `eval-all-20260804T075520357Z-67649bcd`: Phase 0 14, Phase 4.5 11, golden 8, total 33, mutations 11, network 0, five output groups |
| A4 digest stability | PASS | Three real runs retained the digest `sha256:e7c5a5f30287f09ae5c5ce5f29a69f80384cce5687fe0f8ebc6e9d1697d3d5c9`; latest comparison reports `stable_digest_match: true` |
| A4b hierarchy compatibility | PASS | Dropped/reordered/group/glossary adversarial cases pass; all eight candidates report no compatibility failures |
| A5 browser automation | PASS | 20/20 complete browser tests, including empty, imported, new eval, hierarchy links, sync/review/journal/retrieval, themes, accessibility metadata, and responsive layout |
| A6 documentation sync | PASS | 36 README/help/doc tests; 17 contracts across nine documents; zero broken links |
| A7 accessibility | PASS | 11 views × two themes; zero serious/critical findings and zero horizontal overflow |
| A7 changed-module size/whitespace | PASS | Eleven changed production/report modules, zero violations; `git diff --check` clean |
| A7 full repository | PASS | 1,502 Vitest files passed (one skipped), 17,626 tests passed (12 skipped); isolation 12/12; Bats 151 with two skipped; cleanup 13/13 |
| A8 final report generator | PASS | Unit tests fail closed on incomplete stage/evaluator evidence and render ordered absent→imported→new-run proof; it is executed after the Stage 4 merge identity exists |

## Runtime and eyeball evidence

All runtime evidence is under `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/`:

- `imported-evaluation.png` and the root import manifest prove legacy comparison visibility and policy labeling.
- `new-evaluation.png`, `real-evaluation.json`, and per-run reports prove durable dashboard execution and exact counts/digest.
- `hierarchical-backtest.png` plus manual screenshots 11–16 compare hierarchy metrics, source tree, obligations, and reference plan.
- `manual-playwright-walkthrough/` contains 19 named snapshots/screenshots plus the Playwright trace/network/resources.
- `readme-walkthrough.md` records commands run from the linked worktree and the main-root result.
- `documentation-sync.json` and `a11y.json` are machine-readable final gate reports.

The only browser console error during manual review was the optional missing favicon request; no functional, content, security, or accessibility error was observed.

## Coverage map

| Milestone claim | Proof |
|---|---|
| Empty proof precedes non-destructive import | Stage 1 JSON, importer precondition, manifest |
| Imported and new evaluation are usable | A2–A5 and imported/new screenshots |
| Evaluation never leaves main output or reaches network | adapter boundary tests, real output path, network count 0 |
| Full hierarchy remains human-readable without changing leaf scoring | A4b and the three linked comparison artifacts |
| XMind-only policy and glossary snapshots are reproducible | golden compatibility cases and dashboard labels |
| Complete dashboard journey is manually reviewable | Playwright screenshots, snapshots, and trace |
| One tested operator guide explains the system | README tests, doc-sync report, README walk-through |

## Pull request and merge

- Pull request: [#631](https://github.com/xuyin_mstr/qa-skills/pull/631); GitHub reports `CLEAN` and `MERGEABLE` with no pending checks.
- Feature commit: `e9a57fac05da0ada5452fba2e8ccd54c7093a3f9`; release commit: `e8df6d488072b704b205a875603642ec0d858e85`.
- Squash merge commit: `4e978b4cd42f79c4cc143408ffe8b4b83bdd8ece` at `2026-08-04T08:12:27Z`.
- The authoritative main worktree was fast-forwarded to that commit. A fresh merged-main process passed eight focused files / 24 tests and launched `eval-all-20260804T081303908Z-66b9382b` with 33 cases, 11 mutations, zero network attempts, and the same stable digest.
- `writeWorkflowVerificationReport.mjs` then validated the complete `absent → 5 imported → eval-all-20260804T081303908Z-66b9382b` sequence and wrote both the tracked final report and main-output JSON evidence.

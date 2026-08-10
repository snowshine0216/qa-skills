# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving strict Stage 1→7 gates, human approvals, real outer-orchestrator and rollout evidence, and the production model boundary.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`.
- Just completed: the user-authorized exceptional Stage 1 review-and-fix wave. All three residual load-bearing findings were fixed test-first at `49f2aa75` and the required scoped `gpt-5.6-sol`/high re-review was clean.
- **Stage 1 — Revised five-project source fidelity** remains open at Task 1.5 because A5, fresh live E1, E2, and the exact-candidate gate still require human inputs and approval.
- Next: resume **Stage 1 — Revised five-project source fidelity** at the human-evidence boundary only.
  - Milestone: "On one exact promoted commit, complete Jira search/comment/changelog hydration for only `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN` produces sanitized source-record v2 artifacts, atomically rebuilt projections, approved support-actor and Case Status dispositions, and a zero-mismatch live reconciliation."
- Remaining after that: Stages 2–7, strictly in plan order. Do not start Stage 2 until the exact-HEAD Stage 1 A1–A5/E1–E2 gate is valid and Stage 1 is closed.
- Integration branch: `codex/customer-defect-triage` (Stage 1 worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`).

## Branch + PR

- Branch: `codex/customer-defect-triage-s1`.
- Current implementation HEAD before this handoff refresh: `49f2aa75` (`fix(customer-defects): harden stage one evidence freshness`).
- PR: none yet. The branch has no upstream and has not been pushed or merged.

## Environment & ports

- Verified toolchain in this worktree: Node.js `v25.8.1`, npm `11.11.0`.
- Planned internal service: unauthenticated `0.0.0.0:4319`; no service is running for this stage.
- Durable output root: `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/`.
- Live Jira reads require `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN`, loaded through `lib/env.mjs` from the repository's ignored environment files. Do not print or commit them.
- SDD ledger and reports are local, gitignored state under `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/`; do not add them to Git.

## Done (with evidence)

- [x] Created the Stage 1 branch and retained the plan-wide SDD ledger. Baseline `npm test` was green before Stage 1 changes: 1,627 Vitest files / 19,229 tests, isolation gate, 153 Bats tests, and cleanup 13/13.
- [x] Completed Tasks 1.1–1.4 with TDD and clean task reviews: revised gate registration, exact source policy/approval boundaries, five-project Jira hydration and source-record v2 normalization/redaction, and atomic projection rebuilding.
- [x] Took Task 1.5 through five review/fix rounds. Its task-level implementation review was clean at `31398515`, but exact-HEAD A1–A5/E1–E2 and human approvals remained pending.
- [x] Completed one Stage 1 broad-review fix wave at `8efe9d78`. Evidence: 19 focused Stage 1 test files / 234 tests passed; literal A1–A4 commands passed in isolated temporary output; A3 reported zero excluded-project records and zero replay mismatches; `git diff --check` was clean.
- [x] Preserved the immutable Stage 5 contract. Verified SHA-256: `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- [x] Ran the one allowed scoped re-review of `31398515..8efe9d78`. It confirmed the live support approval wiring, exact scope/fail-closed fields, derived A1 exclusion count, and valid divergent-journal regression were fixed.
- [x] Received explicit user authorization on 2026-08-10 for exactly one additional focused Stage 1 fix-and-scoped-re-review wave.
- [x] Fixed the three residual findings at `49f2aa75` with captured RED→GREEN evidence: E1 `generatedAt` is bound to Git author time, A3 traverses actual rebuild output as files only, and A2/A4 require the complete reviewed suite/assertion contract.
- [x] Completed the required scoped `gpt-5.6-sol`/high re-review. All three findings were `ADDRESSED`; there was no new Critical/Important breakage and no out-of-scope observation.
- [x] Fresh controller verification at `49f2aa75`: 19 focused Stage 1 test files / 239 tests passed; literal A1–A4 passed in an isolated temporary output root; A1 exclusions, A3 exclusions, and A3 replay mismatches were zero; A2 was 29/29 and A4 was 22/22; `git diff --check` was clean.
- [x] Captured a prior read-only E1 at `31398515` with 33 records, zero mismatches, and zero exclusions. This evidence is now explicitly stale and non-authorizing because HEAD and evidence semantics advanced through `49f2aa75`.
- [ ] Stage 1 is not complete. No valid current E1, A5, E2, or green exact-HEAD Stage 1 gate exists.

## Remaining (ordered)

- [ ] After any later commit, rerun the 239-test focused Stage 1 suite and literal A1–A4 on the final exact candidate HEAD. Keep the full-suite load-timeout limitation explicit; the `49f2aa75` verification is implementation-wave evidence, not permission to reuse stale gate artifacts.
- [ ] Populate `skills/customer-defect-triage/config/support-actors.json` only with genuine Jira account IDs that the user has supplied or approved; never invent IDs. Capture commit-bound support-actor approval and the Case Status decision.
- [ ] Run a fresh real read-only E1 on the exact candidate HEAD. Have the user sample the Jira reconciliation and approve E1/E2.
- [ ] Run A5 and write the typed, hash-bound Stage 1 gate only after A1–A5 and E1–E2 are complete; verify the gate's candidate commit equals the current HEAD.
- [ ] Perform the final Stage 1 review and `stage-done` closeout, merge the Stage 1 branch into `codex/customer-defect-triage`, and only then begin Stage 2.

## Deviations

- The historical Stage 1/2 chain was not cherry-picked or rewritten. Useful source-shape and provenance behavior was reimplemented as fresh regression coverage; obsolete six-project behavior remains superseded.
- The post-change full `npm test` gate is not green. One completed run reported seven timeouts in two unchanged `qa-browser-test` test files because `cp -Rpc` exceeded the fixed 4-second `SMALL_BINARY_TIMEOUT_MS` under full-suite load (19,361 tests passed, 12 skipped; isolation, 153 Bats, and cleanup passed). Both files then passed together in isolation, 9/9 in 8.36 seconds. A later full-suite attempt exited 8 during Vitest without per-test diagnostics. Stage 1 changes do not touch those files, but the limitation must not be hidden.
- Task 1.5 used all five task fix rounds, then Stage 1 used its normal broad-review fix wave and scoped re-review. The user explicitly authorized one exceptional focused wave; it was used once at `49f2aa75` and is now exhausted.
- The earlier E1 was intentionally not promoted after HEAD advanced. Neither fix wave produced live E1, A5, E2, or a green gate, so stale evidence cannot authorize Stage 1.

## Awaiting human confirmation

- Genuine Jira support-account IDs and the commit-bound support-actor approval; the registry is intentionally empty/fail-closed today.
- The Case Status semantic decision. Preserve `caseStatusCandidate` unless the user explicitly approves a different disposition.
- Fresh exact-HEAD E1 Jira sampling and E2 approval after the residual code findings are clean.
- Final Stage 1 A1–A5/E1–E2 gate approval before closeout.

## Gotchas & landmines

- Source scope is exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` must remain excluded.
- `support-actors.json` is intentionally empty. At `49f2aa75`, live reconciliation must fail closed without a genuine approved support registry.
- The three prior trust-boundary residuals are fixed and scoped-review-clean at `49f2aa75`; do not reopen or broaden them without new evidence.
- Do not reuse historical gates, old output directories, or the stale `31398515` E1. All authorizing evidence must bind to one new exact candidate commit.
- Keep `caseStatusCandidate` unless human semantic approval explicitly changes it.
- Do not start Stage 2, write A5, or declare the Stage 1 gate green before all residuals, live evidence, and approvals are complete.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`; its SHA-256 must remain `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- Do not commit `.superpowers/sdd/`; it contains the local ledger, review packages, and reports needed to resume.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
test "$(git branch --show-current)" = "codex/customer-defect-triage-s1"
git status --short --branch
git log -2 --oneline
sed -n '1,280p' docs/handoffs/2026-08-10-customer-defect-triage.md
sed -n '1,260p' .superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md
```

After that inspection, obtain genuine support-account IDs and the user's commit-bound support/Case Status decisions before generating fresh exact-candidate A5/E1/E2 evidence. Do not start Stage 2.

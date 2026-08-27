# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Just closed: **Stage 4 — Proven-absence registry, capture-failure evidence, and real knowledge-save visibility** (PR #790, squashed into `wayfinder/qbt-improvement-clusters` as `cf7ee8889da2029e41dd4a072874336c2451bf4b`)
- Next: push the resolved/final-reviewed integration branch and complete the user-authorized merge of final PR [#791](https://github.com/xuyin_mstr/qa-skills/pull/791)
- Remaining after that: none in this workstream plan
- Integration branch: `wayfinder/qbt-improvement-clusters` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`)

## Branch + PR

- Active branch: `wayfinder/qbt-improvement-clusters`
- Stage 4 PR: [#790](https://github.com/xuyin_mstr/qa-skills/pull/790) — merged
- Stage 4 squash commit: `cf7ee8889da2029e41dd4a072874336c2451bf4b`
- Stage 4 branch: deleted
- Final integration-to-base PR: [#791](https://github.com/xuyin_mstr/qa-skills/pull/791) — open against `main`; conflicts resolved locally and merge authorized

## Environment & ports

- No app services or ports are required.
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`
- Node: `v25.8.1`
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.

## Done (with evidence)

- [x] All four stages are closed: [#769](https://github.com/xuyin_mstr/qa-skills/pull/769), [#776](https://github.com/xuyin_mstr/qa-skills/pull/776), [#788](https://github.com/xuyin_mstr/qa-skills/pull/788), and Stage 4 [#790](https://github.com/xuyin_mstr/qa-skills/pull/790), squashed into the integration branch as `cf7ee8889da2029e41dd4a072874336c2451bf4b`.
- [x] Stage 4 delivered the run-scoped proven-absence registry; canonical no-spawn failures for later Pause-only work; mixed-unit projections that drop proven work while retaining its failing edge; append-only malformed-capture evidence; and Git-HEAD-aware force promotion plus knowledge-save visibility for the three closed classes.
- [x] Final-review Stage 4 gates passed after correction: A1 129/129, A2 70/70 plus silent-failure inventory 4/4, A3 131/131, A4 82/82, lifecycle 41/41, QBT ratchet clean, and `git diff --check main` clean.
- [x] The post-`main` full suite completed with 2,100 passed + 1 skipped Vitest files and 23,818 passed + 12 skipped tests; its two inventory-regression failures and one skill-link Bats failure reproduce unchanged at exact `origin/main` (`c797b1aac`) and are classified pre-existing. Isolation passed 12 suites and cleanup passed 13 checks.
- [x] The broad Standards/Spec review found and closed full-URL editor-route misclassification, caller-owned accumulator mutation, pure-transform mutation, selection/I/O boundary mixing, committed whitespace defects, and QPO tracker leakage. No remaining Stage 1–4 behavioral or out-of-scope product finding remained.
- [x] Merged exact `origin/main` (`c797b1aac`) into the integration branch as `b6d11c2f3`; resolved `CHANGELOG.md`, `TODOS.md`, `VERSION`, and `vitest.config.js` without discarding either side, while `CONTEXT.md` auto-merged cleanly.
- [x] Final pre-landing review found and closed two P0s: absence registry publication now precedes terminal completion, and unreadable/malformed prior sync evidence fails closed before repository writes. The combined focused regression run passed 153/153 tests.
- [x] User-confirmed E1 evidence remains under `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-4-e1/`: `inspection.json` records 11/11 artifact assertions, `test.log` captures focused verification, and the deterministic two-run hash proves stable fixture output.

## Remaining (ordered)

- [ ] Push the final conflict-resolution and pre-landing commits, then complete the user-authorized merge of PR [#791](https://github.com/xuyin_mstr/qa-skills/pull/791); no stage implementation remains.

## Deviations

- Stage 2 expanded from output-driven pooling into an explicit generation-ownership fence after adversarial review reproduced late-writer races across canonical promotion, terminal events, resume, reports, v2/v3 ingestion, and check commits.
- All pool-managed serial and parallel children now write `attempts/<generation>/result.json`; serial execution still uses the base session/account. Prepared-batch layout advanced to v2 so active v1 batches fail closed, while inactive historical v1 data remains readable.
- Active lane usernames are persisted as reservation identity, but passwords remain environment-only and never enter ledgers or evidence.
- Legacy direct/manual canonical commits remain intentionally compatible outside managed pools.
- Stage 3 deviation approved by the user on 2026-08-26: preserve the exact generation-blind `<owner>/.playwright-cli/<unitId>` screenshot interface and broaden the dispatch lifecycle/runtime contract with parent-adapter stale-child termination.
- Every external child attempt receives a stable dispatch identity before spawn and a parent-recorded runtime/task-handle binding after spawn. On a 45-minute stall, advancement returns `termination_required` and performs no session close, stall append, screenshot cleanup, retry, launch, or exhaustion until the exact create-only parent-adapter-published terminated receipt validates.
- Trust boundary: `authored_by: parent` is a behavioral parent-orchestrator contract, not a cryptographic origin claim. Exact validation proves canonical record content and provenance coordinates, but cannot prove authorship against a hostile child with the same filesystem/runtime authority; runtime-signed attestations and parent-only storage are unavailable and out of Stage 3 scope. Lifecycle wiring must expose publication only through parent runtime-adapter APIs, consistent with `docs/reference/codex-subagent-dispatch.md`.
- After receipt validation the order is fixed: `closeAndVerifyGone` -> stall append -> existing screenshot cleanup -> retry mark/spawn for attempts 1–2; attempt 3 uses the same gate before synthetic exhaustion. Already-running siblings may still commit, but no new launch occurs while any termination remains outstanding. Classic/manual execution shares this lifecycle, and runtimes without cancellable handles fail closed.
- Stage 4 broadens the planned proven-absence path across both classic/manual and v3 dispatch, persists authoritative dispatched-scenario sidecars, and commits synthetic outputs through the same current-generation lifecycle/digest fence used by real executor results.
- Malformed finding capture is instrumentation evidence only: rejected payload and command output append to the unit result without changing its scenario status. Missing capture files remain non-fatal.
- Force promotion compares the three closed finding classes against Git HEAD, while rendered updates still merge into the working tree and use the existing staging path. Unreadable HEAD or sync evidence fails closed rather than being interpreted as absence.
- Final review split proven-absence disposition I/O from selection, made consolidation/lifecycle planning immutable, and hardened editor exclusion for full `/edit` URLs without changing the verified Stage 4 artifact contract.
- The unneeded `.scratch/qpo-improvement-clusters/` tracker tree and combined QBT/QPO tracker handoff were removed before the final PR. The separately approved clone-stability repairs in `docs/superpowers/plans/2026-08-24-qbt-baseline-repair.md` remain as an explicit scope exception because removing them reproducibly breaks the blocking repository suite in three pre-existing QPO/customer-defect harness paths; they contain test-harness/evidence repair, not QPO feature implementation.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Managed output ownership is exact: unit kind, retry identity, declaration path, lifecycle owner, and terminal digest must agree. Do not reintroduce canonical fallback for a managed dispatch.
- Screenshot staging remains generation-blind by approved design. Cleanup alone is never a fence: only the exact parent-adapter-published terminated receipt followed by verified session closure permits cleanup and reuse of the unit path.
- Do not launch unrelated pending work while any `termination_required` is unresolved. Valid output from already-running siblings may still be committed.
- Do not treat elapsed time, missing output, Playwright session closure, process scans, or a missing screenshot directory as child-termination evidence. The runtime/task-handle receipt is authoritative; missing cancellable handles fail closed.
- Preserve serial concurrency semantics independently from output fencing: an attempt-scoped result path does not imply a `wN` lane or parallel login.
- Keep account identity durable but credentials ephemeral. Reservation evidence may contain usernames; it must never contain passwords.
- Deferred pool/account hardening remains under `TODOS.md` → “QBT pool ownership and account reservations (v0.17.1.23)”; non-blocking pre-landing/adversarial P1 followups are under “QBT executor and termination lifecycle (v0.17.1.24)”.
- Non-blocking Stage 4 adversarial followups are recorded under `TODOS.md` → “QBT proven-absence and knowledge visibility (v0.17.1.25)”: bound capture-evidence fan-in, allocate atomic capture IDs, clear stale mixed projection sidecars, preserve force history on unreadable reports, and quarantine corrupt absence registries.
- Registry publication must precede terminal publication. A terminal result without its known-absence proof can make resume dispatch work that should synthesize.
- Synthetic Pause-only results must preserve the dispatched scenario and current-generation declaration/digest contract; mixed projections are authoritative input and must not survive after a unit returns to unchanged classification.
- The literal “no QPO files” final-review line is narrowed by the approved baseline-repair plan: no QPO tracker or feature implementation ships, but the clone-verification fixture/test repairs remain load-bearing for `npm test`.
- `main` advanced through v0.17.1.26 during this staged workstream. The five shared metadata/glossary/test-config paths have now been reconciled while preserving both sides; the integration release advances to v0.17.1.27.
- The full repository suite takes roughly 14–18 minutes and emits expected negative-path diagnostics such as malformed patches, missing git repositories, and OIDC wait messages.
- Keep using this dedicated worktree; do not remove it during stage transitions.

## Next command to run

```bash
git push origin wayfinder/qbt-improvement-clusters
```

# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Just closed: **Stage 3 — Trim Executor preamble and move screenshot hop into orchestrator glue** (PR #788, squashed into `wayfinder/qbt-improvement-clusters` as `1e2e159182d5a2b9ad1e070831c48e31daa94ec4`)
- Next: **Stage 4 — Proven-absence registry, capture-failure evidence, and real knowledge-save visibility**
  - Milestone: "The first consumption Pause proof writes a run-scoped registry; later Pause-only units synthesize canonical failures without spawning, mixed units run with Pause work dropped and still fail that edge, malformed finding payloads survive as capture evidence without failing the unit, and knowledge-save reports/force-promotes the three closed finding classes against Git HEAD."
- Remaining after that: final whole-branch review and open the integration-to-base PR without merging it
- Integration branch: `wayfinder/qbt-improvement-clusters` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`)

## Branch + PR

- Active branch: `wayfinder/qbt-improvement-clusters`
- Stage 3 PR: [#788](https://github.com/xuyin_mstr/qa-skills/pull/788) — merged
- Stage 3 squash commit: `1e2e159182d5a2b9ad1e070831c48e31daa94ec4`
- Stage 3 branch: deleted
- Stage 4 branch/PR: none
- Final integration-to-base PR: none

## Environment & ports

- No app services or ports are required.
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`
- Node: `v25.8.1`
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.

## Done (with evidence)

- [x] Stages 1–2 remain closed in PRs [#769](https://github.com/xuyin_mstr/qa-skills/pull/769) and [#776](https://github.com/xuyin_mstr/qa-skills/pull/776); Stage 3 closed in PR [#788](https://github.com/xuyin_mstr/qa-skills/pull/788) and was squashed into the integration branch as `1e2e159182d5a2b9ad1e070831c48e31daa94ec4`.
- [x] Stage 3 delivered GAP-2607 relevance gating, compact one-task prompt/output contracts, pinned Playwright-owner screenshot staging, citation-preserving commit-time copy, and the parent-adapter termination fence for every managed external attempt.
- [x] Exact Stage 3 gates passed: A1 204/204, A2 53/53, A3 62/62, A3b 146/146, docs 64/64, and QBT ratchet clean.
- [x] Full `npm test` passed with 1,972 passed + 1 skipped files and 22,870 passed + 12 skipped tests; isolation passed 12 suites, Bats 164 tests, cleanup 13 checks, and the pre-push core hook 2,712 tests.
- [x] User-confirmed E1a/E1b evidence remains under `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-3-e1/`:
  - Prompt evidence: `selector-prompt.txt`, `export-options-prompt.txt`, and `prompt-inspection.json`.
  - Lifecycle evidence: `pre-receipt-inspection.json`, `post-receipt-inspection.json`, `screenshot-staging-inspection.json`, and `run/spawn_manifest_retry_generation_2.json`.
  - Focused verification log: `test.log`.

## Remaining (ordered)

- [ ] Implement, verify, inspect, and close Stage 4 on its own branch and PR.
- [ ] Run the final whole-branch review and open the integration-to-base PR without merging it.

## Deviations

- Stage 2 expanded from output-driven pooling into an explicit generation-ownership fence after adversarial review reproduced late-writer races across canonical promotion, terminal events, resume, reports, v2/v3 ingestion, and check commits.
- All pool-managed serial and parallel children now write `attempts/<generation>/result.json`; serial execution still uses the base session/account. Prepared-batch layout advanced to v2 so active v1 batches fail closed, while inactive historical v1 data remains readable.
- Active lane usernames are persisted as reservation identity, but passwords remain environment-only and never enter ledgers or evidence.
- Legacy direct/manual canonical commits remain intentionally compatible outside managed pools.
- Stage 3 deviation approved by the user on 2026-08-26: preserve the exact generation-blind `<owner>/.playwright-cli/<unitId>` screenshot interface and broaden the dispatch lifecycle/runtime contract with parent-adapter stale-child termination.
- Every external child attempt receives a stable dispatch identity before spawn and a parent-recorded runtime/task-handle binding after spawn. On a 45-minute stall, advancement returns `termination_required` and performs no session close, stall append, screenshot cleanup, retry, launch, or exhaustion until the exact create-only parent-adapter-published terminated receipt validates.
- Trust boundary: `authored_by: parent` is a behavioral parent-orchestrator contract, not a cryptographic origin claim. Exact validation proves canonical record content and provenance coordinates, but cannot prove authorship against a hostile child with the same filesystem/runtime authority; runtime-signed attestations and parent-only storage are unavailable and out of Stage 3 scope. Lifecycle wiring must expose publication only through parent runtime-adapter APIs, consistent with `docs/reference/codex-subagent-dispatch.md`.
- After receipt validation the order is fixed: `closeAndVerifyGone` -> stall append -> existing screenshot cleanup -> retry mark/spawn for attempts 1–2; attempt 3 uses the same gate before synthetic exhaustion. Already-running siblings may still commit, but no new launch occurs while any termination remains outstanding. Classic/manual execution shares this lifecycle, and runtimes without cancellable handles fail closed.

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
- The full repository suite takes roughly 14–18 minutes and emits expected negative-path diagnostics such as malformed patches, missing git repositories, and OIDC wait messages.
- Keep using this dedicated worktree; do not remove it during stage transitions.

## Next command to run

```bash
git switch -c wayfinder/qbt-improvement-clusters-s4
```

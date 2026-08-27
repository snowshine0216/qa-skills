# Handoff — QBT improvement clusters

## Goal

Ship the four resolved qa-browser-test improvement clusters on the long-lived integration branch, one reviewed and verified stage at a time.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-24-qbt-improvement-clusters.md`
- Current: **Stage 3 — Trim Executor preamble and move screenshot hop into orchestrator glue** (in progress on `wayfinder/qbt-improvement-clusters-s3`; no commit or PR)
  - Milestone: "Every executor still receives one complete task, but unrelated units omit GAP-2607, prompt contracts are compact and non-duplicated, screenshots write only to the pinned Playwright owner and are copied with citation-preserving basenames into canonical scenario/object storage."
- Previously closed: Stage 1 in PR #769; Stage 2 in PR #776, squashed into `wayfinder/qbt-improvement-clusters` as `354bb91ad`
- Remaining after this: Stage 4 — Proven-absence registry, capture-failure evidence, and real knowledge-save visibility
- Integration branch: `wayfinder/qbt-improvement-clusters` (worktree kept at `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`)

## Branch + PR

- Branch: `wayfinder/qbt-improvement-clusters-s3`
- Stage 3 PR: none
- Stage 3 commit: none
- Stage 2 PR: [#776](https://github.com/xuyin_mstr/qa-skills/pull/776) — merged
- Stage 2 squash commit: `354bb91ad9431aed4377cafef7ce1fd11778f9a6`
- Final integration-to-base PR: none

## Environment & ports

- No app services or ports are required.
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters`
- Node: `v25.8.1`
- Durable QA runs remain under the primary checkout's `output/`, never this managed worktree.

## Done (with evidence)

- [x] Stage 1 is closed in PR [#769](https://github.com/xuyin_mstr/qa-skills/pull/769); Stage 2 is closed in PR [#776](https://github.com/xuyin_mstr/qa-skills/pull/776) and merged as `354bb91ad`, with its exact A1–A4 gates, E1 evidence, adversarial review, full suite, and pre-push hook green.
- [x] Stage 3 Task 3.1 accepted: GAP-2607 relevance gating and compact, non-duplicated one-task prompt/finding/output contracts.
- [x] Stage 3 Task 3.2a/b accepted: pinned Playwright owner setup and screenshot-hop contract coverage.
- [x] Stage 3 Task 3.2c implementation plus owner persistence/documentation are green. The coverage audit added public-seam regressions proving that the C3-enabled result skeleton retains its fields within 8–12 lines and screenshot citation prefixes fail closed.
- [x] Stage 3 Task 3.3 implementation, spec review, and quality review are complete. Follow-up regressions pin `SESSION_NOT_GONE`, exact object-attempt fence correlation, commit/termination-request mutual exclusion, and atomic lock release; final lifecycle evidence is A3b 146/146.
- [x] Parent runtime procedure, CLI help, SKILL pointer, and response-only mirrored cards are green at 74/74. E1a/E1b were generated twice with an identical SHA-256 inventory under `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-3-e1/`.
- [x] Stage 3 controller gates are green: A1 204/204, A2 53/53, A3 62/62, A3b 146/146, A4 docs 64/64, QBT ratchet clean; full `npm test` reported 1,972 passed + 1 skipped files and 22,870 passed + 12 skipped tests, isolation 12 suites, Bats 164, and cleanup 13.
- [x] Human E1a/E1b inspection confirmed the exact prompt inspection and the pre/post receipt, cleanup, generation-2 manifest, and refused-late-write artifacts satisfy the plan table.

## Remaining (ordered)

- [ ] Close Stage 3 with `stage-done`.
- [ ] Complete Stage 4, then run final whole-branch review and open the integration-to-base PR without merging it.

## Deviations

- Stage 2 expanded from output-driven pooling into an explicit generation-ownership fence after adversarial review reproduced late-writer races across canonical promotion, terminal events, resume, reports, v2/v3 ingestion, and check commits.
- All pool-managed serial and parallel children now write `attempts/<generation>/result.json`; serial execution still uses the base session/account. Prepared-batch layout advanced to v2 so active v1 batches fail closed, while inactive historical v1 data remains readable.
- Active lane usernames are persisted as reservation identity, but passwords remain environment-only and never enter ledgers or evidence.
- Legacy direct/manual canonical commits remain intentionally compatible outside managed pools.
- Stage 3 deviation approved by the user on 2026-08-26: preserve the exact generation-blind `<owner>/.playwright-cli/<unitId>` screenshot interface and broaden the dispatch lifecycle/runtime contract with parent-adapter stale-child termination.
- Every external child attempt receives a stable dispatch identity before spawn and a parent-recorded runtime/task-handle binding after spawn. On a 45-minute stall, advancement returns `termination_required` and performs no session close, stall append, screenshot cleanup, retry, launch, or exhaustion until the exact create-only parent-adapter-published terminated receipt validates.
- Trust boundary: `authored_by: parent` is a behavioral parent-orchestrator contract, not a cryptographic origin claim. Exact validation proves canonical record content and provenance coordinates, but cannot prove authorship against a hostile child with the same filesystem/runtime authority; runtime-signed attestations and parent-only storage are unavailable and out of Stage 3 scope. Lifecycle wiring must expose publication only through parent runtime-adapter APIs, consistent with `docs/reference/codex-subagent-dispatch.md`.
- After receipt validation the order is fixed: `closeAndVerifyGone` -> stall append -> existing screenshot cleanup -> retry mark/spawn for attempts 1–2; attempt 3 uses the same gate before synthetic exhaustion. Already-running siblings may still commit, but no new launch occurs while any termination remains outstanding. Classic/manual execution shares this lifecycle, and runtimes without cancellable handles fail closed.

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

```text
/stage-done
```
All Stage 3 automated and human gates are complete; closure, commit, and PR fields remain pending for `stage-done`.

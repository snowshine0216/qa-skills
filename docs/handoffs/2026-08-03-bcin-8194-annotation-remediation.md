# Handoff — BCIN-8194 annotation remediation

## 2026-08-05 dashboard-regression continuation

- Active plan: `docs/superpowers/plans/2026-08-03-bcin-8194-dashboard-regression-remediation.md`.
- Stage 1 PR #626 and Stage 2 PR #628 are merged. Stage 3 implementation and verification are complete on `codex/bcin-8194-dashboard-regression-remediation-s3`; PR [#641](https://github.com/xuyin_mstr/qa-skills/pull/641) is reviewed and authorized for merge to `main` after required checks.
- Authoritative rerun: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`; final report `pass`, zero violations, exit verifier 19/19, default attempt ceiling 5, maximum attempt 3.
- Rejected reruns remain diagnostic only: `20260804T070954Z-978e2c00` exceeded the attempt ceiling; `20260804T121337Z-20db7926` exposed the pre-spawn Phase 0 request-persistence defect and passed only 15/19 checks.
- Markdown verification opened every row in both the annotated archive and authoritative rerun before and after a dashboard restart: archived 70 served + 15 expected missing, fresh 60 served + 5 expected missing, zero unexpected failures and zero browser errors in all four sweeps.
- Root cause of the critical UI escape: server and client halves were unit-tested independently, while the long-lived server reread a newly changed HTML client and returned old raw Markdown to code that assumed JSON. The new full asset-revision pin, content-type fallback, real openArtifact seam tests, all-Markdown sweeps, and restart replay cover that failure mode.
- Requested accounting is visible and verified: every one of 14 phase headlines places walltime and input+output tokens after the disposition; Agent Calls explicitly labels Input tokens, Output tokens, Input + output tokens, Cache read tokens, Cache creation tokens, and Token source.
- Final review also closed a resume-only retry gap: malformed real classifier staging is now removed with persisted feedback, exactly one retry is dispatched, and every later resume fails closed. Its production-path regression passes and the follow-up review returned SHIP with no Critical or Important findings.
- Post-merge gates: both ratchets; all three offline evaluations; 1,513 Vitest files / 17,717 tests; 151 Bats; isolation; cleanup 13/13; Chromium compatibility; and 11 focused dashboard files / 245 tests pass.
- Release target is `0.16.20.0` because upstream advanced through `0.16.19.0` during final verification.

## Goal
Resolve every item in the August 1 BCIN-8194 run annotation archive, then prove the fixes with a fresh normal-lane BCIN-8194 run using supplied local Figma frames. Plan: `docs/superpowers/plans/2026-08-03-bcin-8194-annotation-remediation.md`.

## Stage status
- Plan: `docs/superpowers/plans/2026-08-03-bcin-8194-annotation-remediation.md`
- Just closed: **Stage 5 — Repository regression and fresh BCIN-8194 exit gate** (PR #608, squashed into `codex/bcin-8194-annotation-remediation` as `82c3b17f`)
  - Milestone: "Repository gates pass and one fresh normal-lane BCIN-8194 dry run satisfies every annotation-specific and feature-coverage assertion using only the supplied local PNGs."
- Next: open and merge the final integration PR into `main` under the operator's explicit authorization.
- Integration branch: `codex/bcin-8194-annotation-remediation` (worktree kept at `/Users/xuyin/.codex/worktrees/936e/qa-skills`)

## Branch + PR
- Branch: `codex/bcin-8194-annotation-remediation`
- Stage 1 PR: [#602](https://github.com/xuyin_mstr/qa-skills/pull/602) — merged
- Stage 2 PR: [#603](https://github.com/xuyin_mstr/qa-skills/pull/603) — merged
- Stage 3 PR: [#604](https://github.com/xuyin_mstr/qa-skills/pull/604) — merged
- Stage 4 PR: [#605](https://github.com/xuyin_mstr/qa-skills/pull/605) — merged
- Stage 5 PR: [#608](https://github.com/xuyin_mstr/qa-skills/pull/608) — merged
- Final integration PR: none yet

## Environment & ports
- Repository root: `/Users/xuyin/.codex/worktrees/936e/qa-skills`
- Runtime: repository Node/npm environment; no service is required for focused unit tests.
- Run dashboard is served by `tools/run-dashboard/server.mjs` when visual evidence becomes available.
- Exit-gate UX source: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames`.

## Done (with evidence)
- [x] Supplied PNG frames are validated, deterministically copied and hashed into the current run, with drift-safe resume behavior — focused local-frame suites: 12 tests passing.
- [x] Valid local frames take precedence over stored Figma URLs and suppress Phase 0.5 live dispatch — focused Phase 0.5/prompt/trace suites: 86 tests passing.
- [x] CLI accepts `--figma-frames-dir`; Bats help/path gate: 7 passing, 2 expected skips.
- [x] Intentional probe and rejected-round relocation emits paired trace I/O and folded LLM output resolves to the durable archived file — trace ratchet: 29 calls across 15 modules.
- [x] Workflow-state byte compatibility updated for the nullable manifest field — workflow/post-validation suites: 23 tests passing.
- [x] Pre-push core suites passed twice: 122 files and 2,217 tests per push.
- [x] Stage 1 merged as `8816b137` through PR #602.
- [x] Invocation rows separate `executing_phase` from `state_phase_before_entry`, and raw CLI text is excluded from the append-only trace — provenance/report gate: 263 tests passing.
- [x] New native manifests carry unique parent receipt paths; validated receipts outrank runtime-specific profiles and unknown runtime never borrows Sonnet — Stage 2 merged as `f3bc5c93` through PR #603.
- [x] Markdown is rendered server-side with pinned `markdown-it` 14.1.0 (`html:false`, `linkify:false`, stricter `data:` refusal) and defaults to an accessible Rendered/Raw viewer — dashboard/security gate: 134 tests passing.
- [x] Archive annotation requires an accessible confirmation and writes exactly one append-only `retracted:true` revision; Cancel and Escape write nothing.
- [x] Stage 2 pre-push core suites passed: 124 files and 2,233 tests.
- [x] Explainable wiki scoring records source-labelled terms, per-field contributions, corpus rarity, coverage, gates, adjustments, and deterministic rejection reasons.
- [x] The frozen BCIN-8194/8038/8729 corpus achieves Recall@5, Precision@5, and NDCG@5 of 1.00 with zero hard negatives selected.
- [x] Phase 0 persists complete wiki decisions through reduced reports and the dashboard; selected results link to evidence while rejected rows remain informational.
- [x] Stage 3 focused retrieval/orchestrator gates passed 263 tests; the pre-push core suite passed 124 files and 2,236 tests.
- [x] Stage 3 merged as `5f74040d` through PR #604.
- [x] Phase 1 enforces the exact GitHub risk table schema, legal source/state values, one change per row, distinct descriptions, concrete regression oracles, and diff-grounded risk shapes.
- [x] Artifact lookup producer/consumer claims now come from append-only trace I/O; untraced rows say so, and lifecycle refresh replaces agent-editable checkmarks.
- [x] Manifest-backed sibling XMind rows expose page, attachment, filename, binary/Markdown hashes, source token, and generation digest; unmanifested sibling XMind fails closed.
- [x] Sibling discovery defaults disabled with schema-v3 provenance and zero dependency/network calls; positive CLI/env opt-in preserves the retrieval benchmark.
- [x] Stage 4 full QPO suite passed 511 files / 5,405 tests with one intentional skip; pre-push core suites passed 124 files / 2,236 tests.
- [x] Stage 4 merged as `1d21cc3d` through PR #605.
- [x] Fresh normal-lane run `20260803T051337Z-9839a5ca` finalized with report reducer status `pass` and 0 violations; it used 12 hash-verified local PNGs, no UX probe, no provisional UX, and sibling retrieval disabled.
- [x] The annotation exit verifier passed 13/13 checks; its dedicated UX-citation mode passed 21/21 claims.
- [x] Stage 5 repository gate passed: 1,411 Vitest files / 17,046 tests, 138 Bats tests / 0 failures, cleanup 13/13, both ratchets, and both retrieval evaluations.
- [x] All 11 annotation IDs are marked resolved in the plan coverage matrix.
- [x] Stage 5 merged as `82c3b17f` through PR #608.

## Remaining (ordered)
- [x] Run Stage 5 repository regression and the exact fresh BCIN-8194 normal-lane exit gate.
- [x] Ship Stage 5 into the integration branch.
- [ ] Open and merge the final integration PR to `main`, as explicitly authorized by the user.

## Deviations
- Stage 1 A3 was corrected to point at the existing `runPhase0_5.smoke.test.mjs`, where the local-frame dispatch-spy case lives; no duplicate test file was created.
- The trace-ratchet baseline moved two emitters from `roundArchival.mjs` to the shared `relocationTrace.mjs`; total trace coverage is preserved while probe and round archival now use one implementation.
- The Stage 1 synthetic dashboard artifact was not fabricated. Its visual check is deferred until the integrated dashboard fixture exists.
- The operator explicitly directed approval-dependent human gates to be recorded and bypassed. Stage 5 E1–E3 and the inherited Stage 1–4 visual gates remain uncaptured and are not represented as passed; see `/Users/xuyin/Documents/Repository/qa-skills/output/verification/bcin-8194-annotation-remediation/s5/human-gates-and-halts.md`.
- The fresh run reached review retry ceilings. Resumes used the operator-authorized `FQPO_PHASE_MAX_ATTEMPTS=0` continuation only after the normal-lane run had already halted; the initial exit invocation stayed exact and non-verbose.
- New receipt-aware manifests intentionally report `unknown_runtime` when the parent does not attest a model; legacy manifests without `dispatch_receipt_path` retain their declared-model rendering.
- The dashboard keeps its no-`innerHTML` invariant: sanitized Markdown is parsed with `DOMParser` and imported as nodes.

## Awaiting human confirmation
- E1 “Synthetic P0.5 dashboard card” — evidence uncaptured because Stage 1 has no rendered dashboard fixture and the integrated dashboard changes land in Stage 2/Stage 5. Settle by capturing `output/verification/bcin-8194-annotation-remediation/s1/local-ux-dashboard.png` from the fresh exit-gate run and verify `provided_local_frames`, the manifest-backed PNG list, no provisional warning, and HTTP-200 artifact links.
- Stage 2 E1 “P0.5/P1 cards, agent table, Markdown, archive modal” — evidence uncaptured in this non-interactive stage transition. Settle from the fresh Stage 5 dashboard and capture `output/verification/bcin-8194-annotation-remediation/s2/dashboard-truth.png`; verify phase labels, receipt/unknown model source, Markdown readability, and archive confirmation copy.
- Stage 3 E1 “Wiki selection and rejection decisions” — evidence uncaptured in this non-interactive stage transition. Settle from the fresh Stage 5 dashboard and capture `output/verification/bcin-8194-annotation-remediation/s3/wiki-retrieval.png`; verify source-labelled query chips, selected/rejected rows, contribution and document-frequency details, gates, and linked selected artifacts.
- Stage 4 E1 “Artifact lookup and sibling lineage” — evidence uncaptured in this non-interactive stage transition. Settle from the fresh Stage 5 dashboard and capture `output/verification/bcin-8194-annotation-remediation/s4/artifact-provenance.png`; verify trace-backed producer/consumer columns, honest `untraced` rows, and manifest-backed page/attachment/hash/generation details.

## Gotchas & landmines
- Do not mine or persist arbitrary operator absolute paths into safe invocation-flag tables; the explicit CLI flag is used only at the ingestion boundary.
- `npm run ratchet:trace` is module-sensitive. Moving trace calls requires an intentional reviewed baseline transfer, not a blind update.
- Preserve append-only annotation history; “Archive” must create one retracted revision and must never physically delete records.
- The user asked that approval-dependent visual halts be recorded and work continue; do not mark uncaptured evidence as passed.

## Next command to run
```bash
gh pr create --base main --head codex/bcin-8194-annotation-remediation
```

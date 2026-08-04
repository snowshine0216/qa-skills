# Handoff — BCIN-8194 dashboard regression remediation

## Goal

Remediate the BCIN-8194 annotation failures by splitting the run dashboard into maintainable domains, restoring every Markdown artifact viewer path, making phase/agent-call accounting explicit, adding first-class manual-gate assignment input, and proving the result with a fresh normal-lane run. The governing plan is `docs/superpowers/plans/2026-08-03-bcin-8194-dashboard-regression-remediation.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-03-bcin-8194-dashboard-regression-remediation.md`
- Active: **Stage 3 — Repository gate and fresh BCIN-8194 exit run**; the first candidate run was rejected by pre-merge review for exceeding the mandatory five-attempt ceiling.
- Previously closed: **Stage 2 — First-class manual-gate assignment input** (PR #628, squashed into `main` as `14a4005221708def0f2a3c4a0c44621978ced667`)
- Previously closed: **Stage 1 — Domain-split coherent dashboard, truthful metrics, and end-to-end Markdown viewer** (PR #626, squashed into `main` as `c3d3c2ea3f847675c5f69c0b26c981f2b61d4868`)
- Stage 3 milestone is reopened pending a replacement fresh run that stays at or below attempt 5.
- Integration target: `main`; the operator explicitly requested one stage PR merged to `main` before the next stage branch is created. Worktree kept at `/Users/xuyin/.codex/worktrees/1bf7/qa-skills`.

## Branch + PR

- Current branch: `codex/bcin-8194-dashboard-regression-remediation-s3`
- Stage 2 branch: `codex/bcin-8194-dashboard-regression-remediation-s2`
- Stage 2 PR: [#628](https://github.com/xuyin_mstr/qa-skills/pull/628), merged to `main` as `14a4005221708def0f2a3c4a0c44621978ced667` on 2026-08-04.
- Stage 1 branch: `codex/bcin-8194-dashboard-regression-remediation-s1`
- Stage 1 PR: [#626](https://github.com/xuyin_mstr/qa-skills/pull/626), merged to `main` as `c3d3c2ea3f847675c5f69c0b26c981f2b61d4868` on 2026-08-04.
- Stage 1 initial base: `origin/main` at `21e8e35c26164dd845391d8007e7e1c612c7905f`
- Latest landing base merged during ship: `origin/main` at `a2f75a96`; verified merged-state head before release metadata: `83c3ee4a`.
- Stage 2 landing base: `origin/main` at `4e4b61da`; release version `0.16.9.0`; squash merge `14a4005221708def0f2a3c4a0c44621978ced667`.

## Environment & ports

- Node.js/Vitest repository dependencies are installed in this worktree.
- Live evidence command: `node tools/run-dashboard/server.mjs --port 0 --main-root /Users/xuyin/Documents/Repository/qa-skills`
- Archived run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260803T051337Z-9839a5ca`
- The live evidence server and Playwright session were closed after capture; no port remains reserved.

## Done (with evidence)

- [x] Reproduced the escaped Markdown failure at the real client boundary: stale `200 text/plain` reached JSON decoding and raised `Unexpected token '#'`.
- [x] Replaced the 2,683-line monolithic dashboard with a 47-line semantic shell plus explicit browser-native ESM and six CSS domains; focused split checks passed 61/61 before later integration work.
- [x] Added a startup-pinned, deterministic, revision-scoped shell/module/style graph with a closed allow-list, API revision mismatch handling, and traversal refusal. Security review found and drove fixes for absolute-form, pre-scoped-manifest, and scheme-relative bypasses.
- [x] Added content-type-aware one-request Markdown negotiation, safe stale-server Raw fallback, Rendered/Raw controls, rendered SHA, and `DOMParser` + `document.importNode` rendering with no `innerHTML`.
- [x] Added a static asset-load guard that stays visible when a legacy hot-read server returns module 404 or a restarted server returns revision 409, then hides only after the complete app dependency graph composes successfully.
- [x] Added truthful phase wall time and lower-bound token aggregation plus explicit Agent Calls columns for input, output, input + output, cache read, cache creation, and token source. Input + output excludes cache usage.
- [x] Added receipt-attested model provenance and human timing-source labels, including explicit mixed recorded sources and `source not recorded` for incomplete provenance.
- [x] Final Stage 1 combined code review approved after the timing-provenance fix; no open Critical or Important findings.
- [x] Stage 1 A1 after latest-main merge: `npx vitest run tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/dashboardAssets.test.mjs` — 2 files, 98 tests passed, exit 0 on 2026-08-04.
- [x] Stage 1 A2 after latest-main merge: `npx vitest run tools/run-dashboard/tests/phaseCardRender.test.mjs tools/run-dashboard/tests/markdownRenderer.test.mjs tools/run-dashboard/tests/dashboardPage.test.mjs tools/run-dashboard/tests/dashboardModules.test.mjs` — 4 files, 87 tests passed, exit 0 on 2026-08-04.
- [x] Stage 1 A3 after latest-main merge: `npx vitest run tools/run-dashboard/tests/*.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs lib/run-trace/tests/dispatchReceipt.test.mjs` — 13 files, 395 tests passed, exit 0 on 2026-08-04.
- [x] Full merged-state repository gate: Vitest 17,496 passed, 12 skipped, and the same 3 pre-existing failures tied to absent gitignored `output/verification/confluence-corpus/s6`; isolation passed, Bats passed 138 with 2 skipped, and cleanup passed 13/13. No Stage 1 regression appeared.
- [x] Stage 1 E1 live browser: archived `context/wiki_knowledge_BCIN-8194.md` and `context/runtime_setup_BCIN-8194.md` each opened as rendered Markdown with HTTP 200; Wiki Raw displayed literal `#` Markdown bytes; no viewer failure/restart banner appeared.
- [x] Stage 1 E1 phase/accounting: P0 and P1 expanded; P1 showed `closed · wall 13m 6s · 8.1k input + output tokens · cost events`; four Phase 1 calls showed `gpt-5.6-terra receipt-attested` and explicit input/output/sum/cache/token-source columns.
- [x] Final-head browser smoke after the latest-main merge and asset-guard fix: `#asset-load-guard.hidden === true` on successful boot, `runtime_setup_BCIN-8194.md` rendered with HTTP 200, and the P1 table exposed the exact explicit token headers before the screenshot was recaptured.
- [x] Eyeball artifact visually inspected: `output/verification/bcin-8194-dashboard-regression-remediation/s1/dashboard-markdown-phase-metrics-and-agent-calls.png` (2813×1801 PNG, approximately 760 KB; generated evidence is gitignored by design).
- [x] Added `--execution-gate-assignments-file <path>` with a complete four-route example and pre-Phase-0 validation, private mode-0600 snapshotting, semantic digesting, create-only canonical/provenance publication, resume idempotency, and one machine-readable `RUN_DIR:` line.
- [x] Hardened the input boundary against option-shaped missing values, feature-ID traversal, source TOCTOU, source-path/environment leakage, swallowed durable flags, canonical/provenance symlinks, realpath escapes, partial publication, and digest changes.
- [x] Required the documented typed evidence fields `operator`, date-time `captured_at`, and `result`; Phase 7 reads assignment content only from the canonical run-local copy and uses provenance only as an integrity attestation.
- [x] Locked the BCIN-8194 four-route promotion through the real `runPhase.mjs phase7` subprocess: a complete pair finalizes, while missing and digest-mismatched pairs persist a halt and write neither final plan nor execution sidecar.
- [x] Stage 2 exact PR-head landing gates after integrity round 4: A1 70/70; A2 20 passed with 2 expected skips; A3 8/8; full execution-contract directory 225/225; supporting provenance/declared-I/O checks 54/54.
- [x] Stage 2 combined specification and adversarial reviews approved after integrity round 4; no remaining Critical or Important blockers.
- [x] Stage 2 E1 captured and inspected at `output/verification/bcin-8194-dashboard-regression-remediation/s2/manual-gate-input.txt`: malformed JSON exits 1 before Phase 0, creates no run output, and points to the supported CLI rather than output-directory patching.
- [x] Candidate run `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T070954Z-978e2c00` was preserved but rejected for `FQPO_PHASE_MAX_ATTEMPTS=8` and Phase 5a attempt 7; the verifier now blocks this as `attempt-ceiling`.
- [x] Refine now regenerates `qa_execution_contract.json` transactionally; the final contract is schema v3 valid with 19 typed manual gates and SHA `0b5daa1d7e1ace9c5eaf9f36aa5bfdd88761e5ea0859b5ecd57ec08c2a630b5d`, equal to the final-plan digest.
- [x] Exhaustive Markdown UI evidence passed before and after restart: archived 85 rows accounted for (70 served, 15 expected missing) and fresh 93 rows accounted for (78 served, 15 expected missing), with zero failures and browser errors.
- [x] All 14 phase headlines show wall time and input + output tokens after disposition; Agent Calls explicitly names input, output, sum, cache read, cache creation, and token source.
- [x] Stage 3 repository gate: 1,492 Vitest files / 17,614 tests passed (12 skipped), isolation 12/12, Bats 151/151 with two expected skips, cleanup 13/13; both ratchets and all three offline evaluations passed.

## Remaining (ordered)

- [x] Ship the Stage 1 branch as PR #626 and merge it to `main` at `c3d3c2ea3f847675c5f69c0b26c981f2b61d4868`.
- [x] Create `codex/bcin-8194-dashboard-regression-remediation-s2` from the updated `origin/main`.
- [x] Execute Stage 2 Tasks 2.1–2.3 test-first and capture A1–A3 plus E1.
- [x] Ship and merge reviewed Stage 2 PR #628 to `main` as `14a4005221708def0f2a3c4a0c44621978ced667`.
- [x] Create `codex/bcin-8194-dashboard-regression-remediation-s3` from updated `main`.
- [ ] Run a replacement BCIN-8194 normal lane with the default/explicit ceiling 5, pass the extended 19-check verifier, and recapture exhaustive Markdown/dashboard evidence.
- [ ] Ship and merge the Stage 3 PR to `main`, then record the PR number and squash-merge SHA in this handoff.

## Deviations

- The operator explicitly replaced the normal stage-done integration-branch topology with sequential stage PRs merged directly into `main`.
- The legacy `lib/run-trace/dashboard/viewModel.mjs` remains above the repository's preferred 200-line target. Stage 1 extracted all new accounting logic to the pure 93-line `accounting.mjs` module and reduced the changed `phaseRow` function from 99 to 26 lines; unrelated legacy size debt was not expanded into this remediation.
- The Stage 1 live browser emitted one console 404 for `/favicon.ico`; it did not affect dashboard assets, API requests, Markdown viewing, or evidence capture.

## Awaiting human confirmation

- none — the operator's instruction to implement, ship, and merge each stage supplied advance authorization for stage closure after the planned evidence was captured.

## Gotchas & landmines

- Do not serve dashboard assets from arbitrary filesystem paths. Only the startup snapshot's exact logical routes may be revision-scoped and served.
- Request-target traversal must be rejected before WHATWG URL normalization; absolute-form and scheme-relative requests have dedicated regressions.
- Do not decode a rendered Markdown response as JSON until status and content type have been validated. `200 text/plain` is the compatibility fallback, not JSON.
- `tokens_total` always means input + output and excludes both cache fields. Partial calls contribute known components only and keep the phase total as a lower bound.
- The Stage 3 full repository gate is now clean without restoring untracked confluence-corpus evidence: 17,614 Vitest tests passed, isolation passed, Bats passed, and cleanup passed.
- Preserve the assignment canonical/provenance pair as one integrity unit. Source-input failures can be corrected with the CLI flag; a damaged immutable run-local pair must be restored together from one trusted backup or replaced by a new run.

## Next command to run

```sh
git status --short && git diff --check
```
